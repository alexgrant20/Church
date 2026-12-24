import { beforeEach, expect, test } from 'bun:test';
import type { Locale } from '@grii/shared';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, emailOutbox, notifications, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { seedHousehold, signIn } from '../person/test-fixtures';
import { purgeNotifications } from './repository';
import { notify, type Notice } from './service';

beforeEach(resetDb);

async function seedReceiver(email: string | null, locale?: Locale) {
	const { branchId } = seeded ?? (seeded = await signIn());
	const {
		people: [person]
	} = await seedHousehold(branchId, [{ email }]);
	if (email) await db.insert(accounts).values({ personId: person.id, locale });
	return person.id;
}
let seeded: Awaited<ReturnType<typeof signIn>> | undefined;
beforeEach(() => (seeded = undefined));

const approved = (personId: string, name = 'Maria'): Notice => ({
	personId,
	kind: 'addition_approved',
	data: { name }
});
const mails = () => db.select().from(emailOutbox).orderBy(emailOutbox.id);
const send = (...notices: Notice[]) => db.transaction((tx) => notify(tx, notices));

test('each notice writes one notification and one email in its receiver language', async () => {
	const indonesian = await seedReceiver('id@mail.id');
	const english = await seedReceiver('en@mail.id', 'en');
	const chinese = await seedReceiver('zh@mail.id', 'zh-Hant');
	await send(approved(indonesian), approved(english), {
		...approved(chinese),
		body: ({ locale }) => 'body in ' + locale
	});
	expect(await db.select().from(notifications).orderBy(notifications.id)).toMatchObject(
		[indonesian, english, chinese].map((personId) => ({
			personId,
			kind: 'addition_approved',
			data: { name: 'Maria' },
			readAt: null
		}))
	);
	expect(await mails()).toMatchObject([
		{
			toEmail: 'id@mail.id',
			subject: 'Penambahan anggota keluarga disetujui: Maria',
			body: 'Penambahan anggota keluarga disetujui: Maria'
		},
		{ toEmail: 'en@mail.id', subject: 'Adding a family member was approved: Maria' },
		{
			toEmail: 'zh@mail.id',
			subject: 'Penambahan anggota keluarga disetujui: Maria',
			body: 'body in id'
		}
	]);
});

test('a rollback removes both', async () => {
	const personId = await seedReceiver('id@mail.id');
	await expect(
		db.transaction(async (tx) => {
			await notify(tx, [approved(personId)]);
			throw new Error('undo');
		})
	).rejects.toThrow('undo');
	expect(await db.$count(notifications)).toBe(0);
	expect(await db.$count(emailOutbox)).toBe(0);
});

test('without an email only the notification is written, and a removed person gets neither', async () => {
	const noEmail = await seedReceiver(null);
	const removed = await seedReceiver('gone@mail.id');
	await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, removed));
	await send(approved(noEmail), approved(removed));
	expect(await db.select({ to: notifications.personId }).from(notifications)).toEqual([
		{ to: noEmail }
	]);
	expect(await db.$count(emailOutbox)).toBe(0);
	await send();
});

test('notifications go after 90 days', async () => {
	const personId = await seedReceiver(null);
	await send(approved(personId, 'old'), approved(personId, 'recent'));
	const age = (name: string, days: number) =>
		db
			.update(notifications)
			.set({ createdAt: new Date(Date.now() - days * 86_400_000) })
			.where(sql`${notifications.data}->>'name' = ${name}`);
	await age('old', 91);
	await age('recent', 89);
	await purgeNotifications(new Date(Date.now() - 90 * 86_400_000));
	expect(await db.select({ data: notifications.data }).from(notifications)).toEqual([
		{ data: { name: 'recent' } }
	]);
});
