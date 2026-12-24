import { createSession } from '../../auth/session/session';
import { db } from '../../../db/client';
import {
	accounts,
	eventSessions,
	events,
	notifications,
	paymentAccounts,
	ticketTypes
} from '../../../db/schema';
import { encryptValue } from '../../../lib/crypto';
import { seedHousehold, signIn } from '../../person/test-fixtures';
import type { Actor } from '../../scope/actor';

export async function bookingFixture(
	options: {
		capacity?: number;
		price?: number;
		account?: boolean;
		currency?: string;
		unique?: boolean;
		admin?: Awaited<ReturnType<typeof signIn>>;
		audience?: 'members' | 'public';
	} = {}
) {
	const admin = options.admin ?? (await signIn());
	const now = new Date();
	const [event] = await db
		.insert(events)
		.values({
			branchId: admin.branchId,
			title: 'Retreat',
			description: '',
			location: 'Hall',
			currency: options.currency ?? 'IDR',
			audience: options.audience ?? 'public',
			oneBookingPerPerson: options.unique ?? true,
			quota: options.capacity,
			bookingOpensAt: new Date(+now - 3600000),
			bookingClosesAt: new Date(+now + 3600000),
			status: 'published'
		})
		.returning();
	const [session] = await db
		.insert(eventSessions)
		.values({
			eventId: event.id,
			name: 'Morning',
			startsAt: new Date(+now + 7200000),
			endsAt: new Date(+now + 10800000),
			capacity: options.capacity
		})
		.returning();
	const [ticket] = await db
		.insert(ticketTypes)
		.values({
			eventId: event.id,
			name: 'General',
			price: options.price ?? 0,
			quota: options.capacity
		})
		.returning();
	if (options.account)
		await db.insert(paymentAccounts).values({
			branchId: admin.branchId,
			isProduction: false,
			clientKey: 'stub',
			serverKeyCipher: encryptValue('stub', 'secrets'),
			serverKeyLast4: 'stub'
		});
	const input = (ids: string[]) => ({
		sessionId: session.id,
		answers: [],
		people: ids.map((personId) => ({ personId, ticketTypeId: ticket.id, addOns: [], answers: [] }))
	});
	async function member(size = 1) {
		const { people } = await seedHousehold(
			admin.branchId,
			Array.from({ length: size }, () => ({}))
		);
		const actor: Actor = { personId: people[0].id, roles: [] };
		return { actor, input: input(people.map(({ id }) => id)) };
	}
	const guest = () => ({
		sessionId: session.id,
		answers: [],
		people: [{ name: 'Guest', ticketTypeId: ticket.id, addOns: [], answers: [] }],
		guest: { name: 'Guest', phone: '12345', email: 'guest@example.test', consent: true }
	});
	return { admin, now, event, session, ticket, member, guest };
}

export async function held(eventId: string) {
	const [row] = await db.$client`
		select e.held_count as event, s.held_count as session, t.held_count as ticket
		from events e join event_sessions s on s.event_id = e.id join ticket_types t on t.event_id = e.id
		where e.id = ${eventId}`;
	return row;
}

export function storedNotifications() {
	const { personId, kind, data } = notifications;
	return db.select({ personId, kind, data }).from(notifications).orderBy(notifications.id);
}

export async function memberCookie(personId: string) {
	await db
		.insert(accounts)
		.values({ personId, passwordHash: 'fixture', passwordSetAt: new Date() });
	return 'grii_session=' + (await db.transaction((tx) => createSession(tx, personId)));
}
