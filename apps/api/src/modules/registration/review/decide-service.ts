import { approveInput, declineInput, personParams } from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { ConflictError, NotFoundError } from '../../../errors';
import { ensureAccount } from '../../account/service';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import { enqueueMail } from '../../outbox/service';
import { addMembers, startHousehold } from '../../person/household/household-service';
import { lockHousehold } from '../../person/household/household-repository';
import type { Actor } from '../../scope/actor';
import { findRegistration, markDecided } from './repository';
import { evaluateRegistration } from './service';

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
			.map(({ submitted, emailTaken }) => ({
				...submitted,
				isRegistrant: undefined,
				email: emailTaken ? null : submitted.email
			}));
		const added = await addMembers(tx, actor, householdId, branchId, members);
		for (const person of added) await ensureAccount(tx, actor.personId, person);
		await markDecided(tx, id, {
			status: 'approved',
			decidedByPersonId: actor.personId,
			householdId
		});
		await audit(tx, actor, id, branchId, 'registration.approved', {
			status: 'approved',
			householdId
		});
		await notifyApproved(tx, registration.contactEmail, added);
		return { householdId };
	});
}

async function notifyApproved(tx: Tx, contactEmail: string, added: { email: string | null }[]) {
	await enqueueMail(
		tx,
		contactEmail,
		'Your registration was approved',
		'Your branch approved your registration. Welcome to the church register.'
	);
	for (const { email } of added) {
		if (!email) continue;
		await enqueueMail(
			tx,
			email,
			'Set your password',
			'An account was made for this email. Open the sign-in page, choose "Set or reset password" and enter this email to set your password.'
		);
	}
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
		await enqueueMail(
			tx,
			registration.contactEmail,
			'Your registration was not approved',
			`Your registration was not approved because ${reason}`
		);
	});
}
