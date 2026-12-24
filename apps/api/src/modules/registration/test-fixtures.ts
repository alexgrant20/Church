import { spyOn } from 'bun:test';
import type { Locale } from '@grii/shared';
import { db } from '../../db/client';
import * as mail from '../mail/send';
import { getLink } from './link/service';
import { requestEmailCode, verifyEmailCode } from './code/service';
import type { CodePurpose } from './code/repository';
import type { Actor } from '../scope/actor';
import { callerAt } from '../person/test-fixtures';

let ipCount = 0;
export const nextIp = () => `10.1.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

export async function verifiedChallenge(email: string, purpose: CodePurpose = 'registration') {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const { challengeToken } = await requestEmailCode(
		purpose,
		email,
		callerAt(nextIp()),
		async () => true
	);
	const code = sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0] ?? '';
	await verifyEmailCode(challengeToken, code, purpose);
	return challengeToken;
}

export async function linkToken(actor: Actor, branchId: string) {
	return (await getLink(actor, branchId)).token;
}

let nikCount = 0;
export function registrant(extra: object = {}) {
	return member({ householdRelation: 'head', isRegistrant: true, ...extra });
}

export function member(extra: object = {}) {
	nikCount += 1;
	return {
		fullName: 'Member ' + nikCount,
		sex: 'female',
		birthDate: '1985-01-01',
		addressLine: 'Main Street',
		provinceCode: '31',
		cityCode: '31.71',
		identityType: 'nik',
		identityNumber: '3175' + String(nikCount).padStart(12, '0'),
		householdRelation: 'spouse',
		isRegistrant: false,
		...extra
	};
}

export { db };

let emailCount = 0;
export async function submitFamily(
	actor: Actor,
	branchId: string,
	people: object[],
	locale?: Locale
) {
	const { submitRegistration } = await import('./submit/service');
	const challenge = await verifiedChallenge(`family${++emailCount}@mail.id`);
	return submitRegistration(
		await linkToken(actor, branchId),
		challenge,
		{ people },
		callerAt(nextIp(), locale)
	);
}
