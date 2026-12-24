import {
	registrationInput,
	type Locale,
	type RegistrationPerson,
	type StoredRegistrationPerson
} from '@grii/shared';
import { inTransaction } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import type { Caller } from '../../../http/caller';
import { recordAudit } from '../../audit/record';
import { sealIdentity } from '../../person/identity';
import { consumeVerifiedEmail, hitIpLimit } from '../code/service';
import { resolveLink } from '../link/service';
import { insertRegistration } from './repository';

function storePerson({
	identityType,
	identityNumber,
	...fields
}: RegistrationPerson): StoredRegistrationPerson {
	if (!identityType || !identityNumber) return { ...fields, identity: null };
	const { identityCipher, identityHash, identityMasked } = sealIdentity(
		identityType,
		identityNumber
	);
	return {
		...fields,
		identity: {
			type: identityType,
			cipher: identityCipher.toString('base64'),
			hash: identityHash.toString('hex'),
			masked: identityMasked
		}
	};
}

// The reply is the same whether or not anyone in the form is already in the register.
export async function submitRegistration(
	token: string,
	challengeToken: string,
	input: unknown,
	{ ip, locale }: Caller
) {
	const link = await resolveLink(token);
	if (!link) throw new NotFoundError();
	const { people } = registrationInput.parse(input);
	return inTransaction(async (tx) => {
		await hitIpLimit(tx, ip, 'submit');
		const email = await consumeVerifiedEmail(tx, challengeToken, 'registration');
		const payload = registrationInput.parse({
			people: people.map((person) => (person.isRegistrant ? { ...person, email } : person))
		});
		const registration = await insertRegistration(tx, {
			branchId: link.branchId,
			kind: 'household',
			payload: { people: payload.people.map(storePerson) },
			contactEmail: email,
			locale
		});
		await recordAudit(tx, {
			actorPersonId: null,
			action: 'registration.submitted',
			entityType: 'registration',
			entityId: registration.id,
			branchId: link.branchId,
			diff: {}
		});
		return registration;
	});
}

type Addition = {
	actorPersonId: string;
	branchId: string;
	householdId: string;
	contactEmail: string;
	person: Omit<RegistrationPerson, 'isRegistrant'>;
	ip: string;
};

// A member asks to add one person to their own household; staff decide it in the same queue.
export function submitAddition({
	actorPersonId,
	branchId,
	householdId,
	contactEmail,
	person,
	ip
}: Addition) {
	return inTransaction(async (tx) => {
		await hitIpLimit(tx, ip, 'submit');
		const registration = await insertRegistration(tx, {
			branchId,
			kind: 'addition',
			targetHouseholdId: householdId,
			payload: { people: [storePerson({ ...person, isRegistrant: false })] },
			contactEmail,
			submittedByPersonId: actorPersonId
		});
		await recordAudit(tx, {
			actorPersonId,
			action: 'registration.submitted',
			entityType: 'registration',
			entityId: registration.id,
			branchId,
			diff: {}
		});
		return registration;
	});
}
