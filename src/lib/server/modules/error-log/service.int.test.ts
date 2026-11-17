import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '$lib/server/db/client';
import { errorLogs } from '$lib/server/db/schema';
import { resetDb } from '$lib/server/db/test/reset';
import { makePerson } from '$lib/server/db/test/factories';
import { logError } from './service';

describe('logError', () => {
	beforeEach(resetDb);

	it('stores an unexpected error with personal data redacted', async () => {
		const person = await makePerson();
		const err = new Error('no account for budi@mail.test');
		await logError(err, { route: '/login', method: 'POST', personId: person.id });
		const [row] = await db.select().from(errorLogs);
		expect(row).toMatchObject({
			message: 'no account for [redacted]',
			route: '/login',
			method: 'POST',
			personId: person.id
		});
		expect(row.stack).not.toContain('budi@mail.test');
	});

	it('stores an error whose message holds a NUL byte', async () => {
		await logError(new Error('invalid byte sequence near %\u0000%'), {
			route: '/api/branches',
			method: 'GET',
			personId: null
		});
		const [row] = await db.select().from(errorLogs);
		expect(row.message).toBe('invalid byte sequence near %%');
	});

	it('stores a thrown non-Error value as text', async () => {
		await logError('boom', { route: null, method: 'GET', personId: null });
		const [row] = await db.select().from(errorLogs);
		expect(row).toMatchObject({ message: 'boom', stack: null });
	});
});
