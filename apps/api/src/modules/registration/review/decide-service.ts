import {
	approveInput,
	declineInput,
	personParams,
	type StoredRegistrationPerson
} from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { ConflictError, NotFoundError } from '../../../errors';
import { ensureAccount, inviteToSetPassword } from '../../account/service';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import { notify } from '../../notification/service';
import { textsFor } from '../../notification/texts';
import { enqueueMail } from '../../outbox/service';
import {
	addMembers,
	lockHousehold,
	startHousehold
} from '../../person/household/household-service';
import type { Actor } from '../../scope/actor';
import { findRegistration, markDecided } from './repository';
import { evaluateRegistration } from './service';

type Registration = Awaited<ReturnType<typeof findRegistration>>;

async function lockPending(tx: Tx, actor: Actor, id: string) {
	personParams.parse({ id });
	const registration = await findRegistration(actor, id, tx);
	if (!registration) throw new NotFoundError();
	if (registration.status !== 'pending') throw new ConflictError();
	return registration;
}

function audit(tx: Tx, actor: Actor, id: string, branchId: string, action: string, after: object) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		action,
		entityType: 'registration',
		entityId: id,
		branchId,
		diff: diffChanges({ status: 'pending' }, { ...after })
	});
}

async function targetHousehold(tx: Tx, actor: Actor, branchId: string, householdId: string | null) {
	if (!householdId) return (await startHousehold(tx, actor, branchId)).id;
	if (!(await lockHousehold(tx, actor, { householdId })))
		throw new ConflictError('error_registration_changed');
	return householdId;
}

function fieldsForApproval({ identity, ...fields }: StoredRegistrationPerson, emailTaken: boolean) {
	return {
		...fields,
		isRegistrant: undefined,
		email: emailTaken ? null : fields.email,
		identityType: identity?.type ?? null,
		identityCipher: identity ? Buffer.from(identity.cipher, 'base64') : null,
		identityHash: identity ? Buffer.from(identity.hash, 'hex') : null,
		identityMasked: identity?.masked ?? null
	};
}

export async function approveRegistration(actor: Actor, id: string, input: unknown) {
	const { householdId: seen } = approveInput.parse(input);
	return inTransaction(async (tx) => {
		const registration = await lockPending(tx, actor, id);
		// Staff may have changed the register since the detail was read; approve only what they saw.
		const {
			approvable,
			householdId: matched,
			people
		} = await evaluateRegistration(registration, tx);
		if (!approvable || matched !== seen) throw new ConflictError('error_registration_changed');
		const { branchId } = registration;
		const householdId = await targetHousehold(tx, actor, branchId, matched);
		const members = people
			.filter(({ match }) => !match)
			.map(({ submitted, emailTaken }) => fieldsForApproval(submitted, emailTaken));
		const added = members.length ? await addMembers(tx, actor, householdId, branchId, members) : [];
		await ensureAccount(tx, actor.personId, added, registration.locale);
		await markDecided(tx, id, {
			status: 'approved',
			decidedByPersonId: actor.personId,
			householdId
		});
		await audit(tx, actor, id, branchId, 'registration.approved', {
			status: 'approved',
			householdId
		});
		await notifyApproved(tx, registration, added);
		return { householdId };
	});
}

async function notifyApproved(
	tx: Tx,
	{ submittedByPersonId: personId, contactEmail, locale, payload }: Registration,
	added: { email: string | null }[]
) {
	if (personId) {
		const data = { name: payload.people[0].fullName };
		await notify(tx, [{ personId, kind: 'addition_approved', data }]);
	} else {
		await enqueueMail(tx, [{ toEmail: contactEmail, ...textsFor(locale).registrationApproved() }]);
	}
	await inviteToSetPassword(
		tx,
		added.flatMap(({ email }) => (email ? [email] : [])),
		locale
	);
}

export async function declineRegistration(actor: Actor, id: string, input: unknown) {
	const { reason } = declineInput.parse(input);
	return inTransaction(async (tx) => {
		const registration = await lockPending(tx, actor, id);
		await markDecided(tx, id, {
			status: 'declined',
			decidedByPersonId: actor.personId,
			declineReason: reason
		});
		await audit(tx, actor, id, registration.branchId, 'registration.declined', {
			status: 'declined',
			declineReason: reason
		});
		await notifyDeclined(tx, registration, reason);
	});
}

// Only someone adding to their own household can sign in already; a new household gets an email.
function notifyDeclined(
	tx: Tx,
	{ submittedByPersonId: personId, contactEmail, locale, payload }: Registration,
	reason: string
) {
	if (!personId)
		return enqueueMail(tx, [
			{ toEmail: contactEmail, ...textsFor(locale).registrationDeclined(reason) }
		]);
	const data = { name: payload.people[0].fullName, reason };
	return notify(tx, [{ personId, kind: 'addition_declined', data }]);
}
