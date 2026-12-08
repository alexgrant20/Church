import { registrationInput } from '@grii/shared';
import { inTransaction } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { recordAudit } from '../../audit/record';
import { consumeVerifiedEmail, hitIpLimit } from '../code/service';
import { resolveLink } from '../link/service';
import { insertRegistration } from './repository';

// The reply is the same whether or not anyone in the form is already in the register.
export async function submitRegistration(
	token: string,
	challengeToken: string,
	input: unknown,
	ip: string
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
			payload,
			contactEmail: email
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
