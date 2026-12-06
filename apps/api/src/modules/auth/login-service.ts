import { loginInput, verifyCodeInput } from '@grii/shared';
import { TooManyRequestsError, UnauthorizedError } from '../../errors';
import { recordAudit } from '../audit/record';
import { sendMail } from '../mail/send';
import { identifierHash } from './identifier';
import { checkCode, issueCode } from './otp';
import { verifyPassword } from './password';
import { findLoginAccount, findStaffRoles, inTransaction, markLoggedIn } from './repository';
import { createSession } from './session';
import { withIdentifierLock } from './throttle-repository';
import { assertNotLocked, clearFailures, registerFailure } from './throttle';

export async function login(input: unknown, _ip: string) {
	void _ip;
	const { email, password } = loginInput.parse(input);
	const hash = identifierHash(email);
	const result = await withIdentifierLock(hash, async (tx) => {
		await assertNotLocked(hash, tx);
		const account = await findLoginAccount(tx, email);
		const valid = await verifyPassword(password, account?.passwordHash);
		if (!valid || !account) {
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
	await sendMail(
		email,
		'GRII sign-in code',
		`Your sign-in code is ${result.code}. It expires in 5 minutes.`
	);
	return { challengeToken: result.challengeToken };
}

export async function verifyLogin(challengeToken: string, code: string) {
	verifyCodeInput.parse({ code });
	const result = await inTransaction(async (tx) => {
		let personId: string;
		try {
			personId = await checkCode(tx, challengeToken, code, 'login');
		} catch (error) {
			// Raising this after commit preserves the wrong-code attempt.
			if (error instanceof UnauthorizedError) return error;
			throw error;
		}
		if (!(await findStaffRoles(personId, tx)).length)
			return new UnauthorizedError('error_code_invalid');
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
	if (result instanceof UnauthorizedError) throw result;
	return result;
}
