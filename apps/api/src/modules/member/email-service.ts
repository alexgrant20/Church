import { normalizeEmail, passwordRequestInput, personParams } from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { ForbiddenError, NotFoundError, ValidationError } from '../../errors';
import type { Caller } from '../../http/caller';
import { ensureAccount, isEmailFree } from '../account/service';
import { assertMayChangeLogin, givePersonEmail } from '../person/service';
import {
	consumeVerifiedEmail,
	requestEmailCode,
	hitIpLimit,
	verifyEmailCode
} from '../registration/code/service';
import type { Actor } from '../scope/actor';
import { loadMyHousehold } from './household-service';

const unavailable = () => new ValidationError({ email: 'error_email_unavailable' });

async function editable(actor: Actor, personId: string, tx?: Tx) {
	personParams.parse({ id: personId });
	const { people } = await loadMyHousehold(actor, tx);
	const person = people.find((p) => p.id === personId);
	if (!person) throw new NotFoundError();
	if (!person.canEdit) throw new ForbiddenError();
	if (personId !== actor.personId) await assertMayChangeLogin(actor, personId, 'email', tx);
	return person;
}

// A taken address is refused at once: the member already knows the household, so nothing leaks.
export async function requestEmailChange(
	actor: Actor,
	personId: string,
	rawEmail: string,
	caller: Caller
) {
	await editable(actor, personId);
	const email = normalizeEmail(passwordRequestInput.parse({ email: rawEmail }).email);
	if (!(await isEmailFree(email))) {
		// A taken lookup spends a code from the same per-IP allowance, so the register cannot be probed freely.
		await inTransaction((tx) => hitIpLimit(tx, caller.ip, 'code'));
		throw unavailable();
	}
	return requestEmailCode('email_change', email, caller, async () => true, personId);
}

export async function confirmEmailChange(
	actor: Actor,
	personId: string,
	challengeToken: string,
	code: string
) {
	await verifyEmailCode(challengeToken, code, 'email_change');
	try {
		await inTransaction(async (tx) => {
			const person = await editable(actor, personId, tx);
			const email = await consumeVerifiedEmail(tx, challengeToken, 'email_change', personId);
			if (!(await isEmailFree(email))) throw unavailable();
			await givePersonEmail(tx, actor.personId, person, email);
			await ensureAccount(tx, actor.personId, { ...person, email });
		});
	} catch (error) {
		// The unique index catches an address taken a moment ago.
		if (error instanceof ValidationError && error.fields.email) throw unavailable();
		throw error;
	}
}
