import { beforeEach, expect, spyOn, test } from 'bun:test';
import { sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { emailCodes, ipThrottles } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { TooManyRequestsError, UnauthorizedError } from '../../../errors';
import * as mail from '../../mail/send';
import { consumeVerifiedEmail, requestEmailCode, verifyEmailCode } from './service';
import { callerAt } from '../../person/test-fixtures';

beforeEach(resetDb);

const always = async () => true;

async function issued(email = 'cesil@gmail.com', ip = '10.0.0.1') {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const { challengeToken } = await requestEmailCode('registration', email, callerAt(ip), always);
	const code = sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0] ?? '';
	return { challengeToken, code, sent: sent.mock.calls.length };
}

const consume = (token: string) =>
	db.transaction((tx) => consumeVerifiedEmail(tx, token, 'registration'));

test('an upper-case email is stored and mailed in lower case', async () => {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const deliver = spyOn({ deliver: always }, 'deliver');
	await requestEmailCode('registration', ' Cesil@Gmail.com ', callerAt('10.0.0.1'), deliver);
	expect(deliver).toHaveBeenCalledWith('cesil@gmail.com');
	expect(sent.mock.calls[0][0]).toBe('cesil@gmail.com');
	const [row] = await db.select().from(emailCodes);
	expect(row.email).toBe('cesil@gmail.com');
});

test('a taken email gets the same reply and no mail', async () => {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const reply = await requestEmailCode(
		'registration',
		'a@x.id',
		callerAt('10.0.0.1'),
		async () => false
	);
	expect(Object.keys(reply)).toEqual(['challengeToken']);
	expect(sent).not.toHaveBeenCalled();
});

test('the eleventh code from one address within an hour is refused', async () => {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	for (let i = 0; i < 10; i++)
		await requestEmailCode('registration', `p${i}@x.id`, callerAt('10.0.0.9'), always);
	await expect(
		requestEmailCode('registration', 'p10@x.id', callerAt('10.0.0.9'), always)
	).rejects.toBeInstanceOf(TooManyRequestsError);
	expect(sent).toHaveBeenCalledTimes(10);
});

test('a blocked address may ask again once its hour has passed', async () => {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const ask = (n: number) =>
		requestEmailCode('registration', `q${n}@x.id`, callerAt('10.0.0.8'), always);
	for (let i = 0; i < 10; i++) await ask(i);
	await expect(ask(10)).rejects.toBeInstanceOf(TooManyRequestsError);
	await db.update(ipThrottles).set({ windowStartedAt: sql`now() - interval '61 minutes'` });
	await ask(11);
	await expect(ask(12)).resolves.toBeDefined();
	expect(sent).toHaveBeenCalledTimes(12);
});

test('a fourth code for one email in 15 minutes looks sent but never verifies', async () => {
	for (let i = 0; i < 3; i++) await issued();
	const fourth = await issued();
	expect(fourth.sent).toBe(0);
	await expect(
		verifyEmailCode(fourth.challengeToken, '123456', 'registration')
	).rejects.toBeInstanceOf(UnauthorizedError);
});

test('a wrong code counts an attempt and is refused', async () => {
	const { challengeToken, code } = await issued();
	const wrong = code === '000000' ? '000001' : '000000';
	await expect(verifyEmailCode(challengeToken, wrong, 'registration')).rejects.toBeInstanceOf(
		UnauthorizedError
	);
	const [row] = await db.select().from(emailCodes);
	expect(row.attempts).toBe(1);
});

test('a verified challenge is consumed once', async () => {
	const { challengeToken, code } = await issued();
	await verifyEmailCode(challengeToken, code, 'registration');
	expect(await consume(challengeToken)).toBe('cesil@gmail.com');
	await expect(consume(challengeToken)).rejects.toBeInstanceOf(UnauthorizedError);
});

test('a challenge verified more than 30 minutes ago cannot be used', async () => {
	const { challengeToken, code } = await issued();
	await verifyEmailCode(challengeToken, code, 'registration');
	await db.update(emailCodes).set({ verifiedAt: sql`now() - interval '31 minutes'` });
	await expect(consume(challengeToken)).rejects.toBeInstanceOf(UnauthorizedError);
});

test('a challenge for another purpose cannot be used', async () => {
	const { challengeToken, code } = await issued();
	await verifyEmailCode(challengeToken, code, 'registration');
	await expect(
		db.transaction((tx) => consumeVerifiedEmail(tx, challengeToken, 'login_request'))
	).rejects.toBeInstanceOf(UnauthorizedError);
});

test('a free address gets the same reply as a taken one even when mail fails', async () => {
	using sent = spyOn(mail, 'sendMail').mockRejectedValue(new Error('Email delivery failed'));
	using logged = spyOn(console, 'error').mockImplementation(() => {});
	const reply = await requestEmailCode(
		'registration',
		'free@mail.id',
		callerAt('1.1.1.1'),
		async () => true
	);
	expect(reply.challengeToken).toBeString();
	expect(sent).toHaveBeenCalledTimes(1);
	await Bun.sleep(0);
	expect(logged).toHaveBeenCalled();
});

test('a code stops working after five minutes', async () => {
	const { challengeToken, code } = await issued();
	const [row] = await db.select().from(emailCodes);
	expect(Math.abs(+row.expiresAt - +row.createdAt - 300_000)).toBeLessThan(5_000);
	await db.update(emailCodes).set({ expiresAt: sql`now() - interval '1 second'` });
	await expect(verifyEmailCode(challengeToken, code, 'registration')).rejects.toBeInstanceOf(
		UnauthorizedError
	);
});

test('the right code is refused after five wrong ones', async () => {
	const { challengeToken, code } = await issued();
	const wrong = code === '000000' ? '000001' : '000000';
	for (const attempt of [wrong, wrong, wrong, wrong, wrong, code])
		await expect(verifyEmailCode(challengeToken, attempt, 'registration')).rejects.toBeInstanceOf(
			UnauthorizedError
		);
});
