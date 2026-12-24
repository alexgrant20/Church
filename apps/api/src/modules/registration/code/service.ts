import { randomInt, timingSafeEqual } from 'node:crypto';
import { normalizeEmail, type Locale } from '@grii/shared';
import { config } from '../../../config';
import { inTransaction, type Tx } from '../../../db/client';
import { TooManyRequestsError, UnauthorizedError } from '../../../errors';
import { codeHash, identifierHash, ipHash, newToken, tokenHash } from '../../auth/identifier';
import { sendMail } from '../../mail/send';
import { textsFor } from '../../notification/texts';
import {
	consumeCode,
	countIpHit,
	findOpenCode,
	insertCode,
	recentCodeCount,
	updateCode,
	type CodePurpose
} from './repository';

const minute = 60_000;

const ipLimits = {
	code: { max: config.IP_CODES_PER_HOUR, seconds: 3600 },
	submit: { max: config.IP_SUBMITS_PER_HOUR, seconds: 3600 },
	login: { max: config.IP_LOGINS_PER_MINUTE, seconds: 60 }
};

export async function hitIpLimit(tx: Tx, ip: string, action: keyof typeof ipLimits) {
	const { max, seconds } = ipLimits[action];
	if ((await countIpHit(tx, ipHash(ip), action, seconds)) > max) throw new TooManyRequestsError();
}

async function storeCode(purpose: CodePurpose, email: string, ip: string, personId: string | null) {
	return inTransaction(async (tx) => {
		await hitIpLimit(tx, ip, 'code');
		const emailHash = identifierHash(email);
		const since = new Date(Date.now() - 15 * minute);
		const challengeToken = newToken();
		// Over the per-email limit the reply looks the same, but the token matches no code.
		if ((await recentCodeCount(tx, emailHash, purpose, since)) >= 3) return { challengeToken };
		const code = String(randomInt(1_000_000)).padStart(6, '0');
		await insertCode(tx, {
			purpose,
			email,
			emailHash,
			personId,
			challengeHash: tokenHash(challengeToken),
			codeHash: codeHash(challengeToken, code),
			expiresAt: new Date(Date.now() + 5 * minute)
		});
		return { challengeToken, code };
	});
}

// deliver decides whether the code is mailed: a taken address gets the same reply and no mail.
export async function requestEmailCode(
	purpose: CodePurpose,
	rawEmail: string,
	ip: string,
	deliver: (email: string) => Promise<boolean>,
	{ personId = null, locale = 'id' }: { personId?: string | null; locale?: Locale } = {}
) {
	const email = normalizeEmail(rawEmail);
	const { challengeToken, code } = await storeCode(purpose, email, ip, personId);
	if (code && (await deliver(email))) {
		const { subject, body } = textsFor(locale).emailCode(code);
		// Not awaited: waiting for SMTP, or failing on it, would tell a caller the address is free.
		void sendMail(email, subject, body).catch((error: unknown) =>
			console.error('Email code not sent', error)
		);
	}
	return { challengeToken };
}

export async function verifyEmailCode(challengeToken: string, code: string, purpose: CodePurpose) {
	const result = await inTransaction(async (tx) => {
		const row = await findOpenCode(tx, tokenHash(challengeToken), purpose);
		if (!row) return new UnauthorizedError('error_code_invalid');
		const expected = Buffer.from(row.codeHash, 'hex');
		if (!timingSafeEqual(expected, Buffer.from(codeHash(challengeToken, code), 'hex'))) {
			await updateCode(tx, row.id, { attempts: row.attempts + 1 });
			// Returned, not thrown, so the counted attempt commits.
			return new UnauthorizedError('error_code_invalid');
		}
		await updateCode(tx, row.id, { verifiedAt: new Date() });
	});
	if (result) throw result;
}

export async function consumeVerifiedEmail(
	tx: Tx,
	challengeToken: string,
	purpose: CodePurpose,
	personId: string | null = null
) {
	const row = await consumeCode(tx, tokenHash(challengeToken), purpose);
	if (!row || row.personId !== personId) throw new UnauthorizedError('error_code_invalid');
	return row.email;
}
