import { beforeEach, expect, spyOn, test } from 'bun:test';
import { resetDb } from '../../db/test-setup';
import { email, password } from '../auth/test-fixtures';
import * as mail from '../mail/send';
import { request, signIn } from '../person/test-fixtures';
import { linkToken } from '../registration/test-fixtures';

beforeEach(resetDb);

async function setup() {
	const { actor, branchId, personId, cookie } = await signIn();
	const free = { email: 'free@mail.id' };
	return {
		'GRII sign-in code': ['Kode masuk GRII', 'auth/login', '', { email, password }],
		'GRII password code': ['Kode kata sandi GRII', 'auth/password', '', { email }],
		registration: ['', `register/${await linkToken(actor, branchId)}/code`, '', free],
		'login request': ['', 'login-requests/code', '', free],
		'email change': ['', `me/people/${personId}/email/code`, cookie, free]
	} as const;
}

for (const kind of [
	'GRII sign-in code',
	'GRII password code',
	'registration',
	'login request',
	'email change'
] as const)
	for (const language of ['en', 'id', '', 'zh-TW'])
		test(`${kind}: a request in "${language}" gets its code in that language`, async () => {
			const [indonesian, path, cookie, body] = (await setup())[kind];
			using sent = spyOn(mail, 'sendMail').mockResolvedValue();
			const response = await request('POST', path, cookie, body, language);
			expect(response.ok).toBe(true);
			const english = indonesian ? kind : 'GRII email code';
			expect(sent.mock.calls).toEqual([
				[
					body.email,
					language === 'en' ? english : indonesian || 'Kode email GRII',
					expect.stringMatching(/\d{6}/)
				]
			]);
		});
