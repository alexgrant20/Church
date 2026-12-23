import { beforeEach, expect, test } from 'bun:test';
import { resetDb } from '../../db/test-setup';
import { actions } from '../payment/midtrans/notify-fixtures';
import { bookingFixture, memberCookie } from '../event/booking/test-fixtures';
import { request } from '../person/test-fixtures';

beforeEach(resetDb);

async function localeOf(cookie: string) {
	return (await (await request('GET', 'auth/me', cookie)).json()).locale;
}

test('a person sets only their own language and each change is audited', async () => {
	const { admin, member } = await bookingFixture();
	const other = await memberCookie((await member()).actor.personId);
	expect(await localeOf(admin.cookie)).toBeNull();
	for (const locale of ['zh-Hant', 'id', 'id']) {
		const response = await request('PUT', 'me/locale', admin.cookie, { locale });
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ locale });
	}
	expect(await localeOf(admin.cookie)).toBe('id');
	expect(await localeOf(other)).toBeNull();
	const audits = await actions('account.locale_changed');
	expect(audits.map(({ diff }) => diff)).toEqual([
		{ locale: { before: null, after: 'zh-Hant' } },
		{ locale: { before: 'zh-Hant', after: 'id' } }
	]);
	expect(audits[0]).toMatchObject({
		actorPersonId: admin.actor.personId,
		entityId: admin.actor.personId
	});
});

test('an unknown language or a signed-out visitor is refused', async () => {
	const { admin } = await bookingFixture();
	expect((await request('PUT', 'me/locale', admin.cookie, { locale: 'fr' })).status).toBe(400);
	expect((await request('PUT', 'me/locale', '', { locale: 'id' })).status).toBe(401);
});
