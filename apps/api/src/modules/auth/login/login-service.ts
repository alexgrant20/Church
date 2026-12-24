import { loginInput, verifyCodeInput } from '@grii/shared';
import { inTransaction } from '../../../db/client';
import { TooManyRequestsError, UnauthorizedError } from '../../../errors';
import type { Caller } from '../../../http/caller';
import { recordAudit } from '../../audit/record';
import { sendMail } from '../../mail/send';
import { textsFor } from '../../notification/texts';
import { hitIpLimit } from '../../registration/code/service';
import { identifierHash } from '../identifier';
import { issueCode, withVerifiedCode } from '../otp/otp';
import { verifyPassword } from '../password-hash';
import { findAccount, markLoggedIn } from '../repository';
import { createSession } from '../session/session';
import { withIdentifierLock } from '../throttle/throttle-repository';
import { assertNotLocked, clearFailures, registerFailure } from '../throttle/throttle';

export async function login(input: unknown, { ip, locale }: Caller) {
	const { email, password } = loginInput.parse(input);
	const hash = identifierHash(email);
	const known = await inTransaction(async (tx) => {
		await hitIpLimit(tx, ip, 'login');
		await assertNotLocked(hash, tx);
		return findAccount(tx, { email });
	});
	// Checked outside a transaction: slow hashing must not hold the connections every page needs.
	const matches = await verifyPassword(password, known?.passwordHash);
	const result = await withIdentifierLock(hash, async (tx) => {
		// Parallel guesses may have locked the email, or a reset changed the password, meanwhile.
		await assertNotLocked(hash, tx);
		const account = await findAccount(tx, { email });
		if (!matches || !account || account.passwordHash !== known?.passwordHash) {
			const locked = await registerFailure(hash, tx);
			return locked
				? new TooManyRequestsError()
				: new UnauthorizedError('error_invalid_credentials');
		}
		const challenge = await issueCode(tx, account.personId, 'login');
		await clearFailures(hash, tx);
		return challenge;
	});
	// A rejected request still commits its failure counter.
	if (result instanceof Error) throw result;
	const { subject, body } = textsFor(locale).signInCode(result.code);
	await sendMail(email, subject, body);
	return { challengeToken: result.challengeToken };
}

export async function verifyLogin(challengeToken: string, code: string) {
	verifyCodeInput.parse({ code });
	return withVerifiedCode(challengeToken, code, 'login', async (tx, personId) => {
		const sessionToken = await createSession(tx, personId);
		await markLoggedIn(tx, personId);
		await recordAudit(tx, {
			action: 'auth.login',
			actorPersonId: personId,
			entityType: 'account',
			entityId: personId,
			branchId: null,
			diff: {}
		});
		return { sessionToken };
	});
}
