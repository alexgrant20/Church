import { passwordRequestInput, passwordSetInput } from '@grii/shared';
import { TooManyRequestsError } from '../../../errors';
import type { Caller } from '../../../http/caller';
import { recordAudit } from '../../audit/record';
import { sendMail } from '../../mail/send';
import { textsFor } from '../../notification/texts';
import { hitIpLimit } from '../../registration/code/service';
import { issueCode, withVerifiedCode } from '../otp/otp';
import { hashPassword } from '../password-hash';
import { inTransaction } from '../../../db/client';
import { findAccount, updatePassword } from '../repository';
import { endAllSessions } from '../session/session';

export async function requestPassword(
	rawEmail: string,
	{ ip, locale }: Caller
): Promise<{ challengeToken: string | null }> {
	const { email } = passwordRequestInput.parse({ email: rawEmail });
	const challenge = await inTransaction(async (tx) => {
		await hitIpLimit(tx, ip, 'code');
		const account = await findAccount(tx, { email });
		if (!account) return null;
		try {
			return await issueCode(tx, account.personId, 'password');
		} catch (error) {
			if (error instanceof TooManyRequestsError) return null;
			throw error;
		}
	});
	if (!challenge) return { challengeToken: null };
	const { subject, body } = textsFor(locale).passwordCode(challenge.code);
	// Awaiting SMTP would make known accounts answer measurably slower.
	void sendMail(email, subject, body).catch(() => console.error('Password code delivery failed'));
	return { challengeToken: challenge.challengeToken };
}

export async function setPassword(challengeToken: string, code: string, password: string) {
	passwordSetInput.parse({ code, password });
	await withVerifiedCode(challengeToken, code, 'password', async (tx, personId) => {
		await updatePassword(tx, personId, await hashPassword(password));
		await endAllSessions(tx, personId);
		await recordAudit(tx, {
			action: 'account.password_set',
			actorPersonId: personId,
			entityType: 'account',
			entityId: personId,
			branchId: null,
			diff: {}
		});
	});
}
