import { beforeEach, expect, spyOn, test } from 'bun:test';
import { db } from '../../../db/client';
import { loginThrottles } from '../../../db/schema';
import { config } from '../../../config';
import { resetDb } from '../../../db/test-setup';
import { email, password, request, seedStaff, beginLogin } from '../test-fixtures';

beforeEach(resetDb);

test('five failures on the normalized email lock a correct password for two minutes', async () => {
	await seedStaff();
	const failures = await Promise.all(
		Array.from({ length: 5 }, () =>
			request('login', { email: ' Budi@Mail.COM', password: 'incorrect password' })
		)
	);
	expect(failures.map((r) => r.status).sort()).toEqual([401, 401, 401, 401, 429]);
	const locked = await request('login', { email, password });
	expect(locked.status).toBe(429);
	expect(await locked.json()).toEqual({ code: 'error_try_again_later' });
	const [row] = await db.select().from(loginThrottles);
	expect(row.failedCount).toBe(5);
	expect(row.identifierHash).toMatch(/^[\da-f]{64}$/);
	expect(row.lockedUntil!.getTime() - Date.now()).toBeWithin(115_000, 120_100);
	await db.update(loginThrottles).set({ lockedUntil: new Date(Date.now() - 1000) });
	expect((await beginLogin()).response.ok).toBe(true);
	expect(await db.$count(loginThrottles)).toBe(0);
});

test('an unknown email reaches the same lock and restarts at one after expiry', async () => {
	const fail = () => request('login', { email: 'missing@mail.com', password });
	for (let i = 0; i < 4; i++) expect((await fail()).status).toBe(401);
	expect((await fail()).status).toBe(429);
	await db.update(loginThrottles).set({ lockedUntil: new Date(Date.now() - 1000) });
	expect((await fail()).status).toBe(401);
	const [row] = await db
		.select({ count: loginThrottles.failedCount, until: loginThrottles.lockedUntil })
		.from(loginThrottles);
	expect(row).toEqual({ count: 1, until: null });
});

test('one visitor cannot flood sign-in or password codes across many emails', async () => {
	using verify = spyOn(Bun.password, 'verify').mockResolvedValue(false);
	const status = async (path: string, body: object) => (await request(path, body)).status;
	for (let i = 0; i < config.IP_LOGINS_PER_MINUTE; i++)
		expect(await status('login', { email: `visitor${i}@mail.com`, password })).toBe(401);
	expect(await status('login', { email: 'last@mail.com', password })).toBe(429);
	expect(verify).toHaveBeenCalledTimes(config.IP_LOGINS_PER_MINUTE);
	for (let i = 0; i < config.IP_CODES_PER_HOUR; i++)
		expect(await status('password', { email: `visitor${i}@mail.com` })).toBe(202);
	expect(await status('password', { email: 'last@mail.com' })).toBe(429);
});

test('password checks hold no database connection', async () => {
	const release = Promise.withResolvers<boolean>();
	using verify = spyOn(Bun.password, 'verify').mockReturnValue(release.promise);
	const count = config.DATABASE_POOL_SIZE + 5;
	const logins = Array.from({ length: count }, (_, i) =>
		request('login', { email: `visitor${i}@mail.com`, password })
	);
	while (verify.mock.calls.length < count) await Bun.sleep(5);
	expect(await db.$count(loginThrottles)).toBe(0);
	release.resolve(false);
	for (const response of await Promise.all(logins)) expect(response.status).toBe(401);
});
