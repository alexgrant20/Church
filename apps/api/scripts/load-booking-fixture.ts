import { db, inTransaction } from '../src/db/client';
import { accounts, households, people, sessions, ticketTypes } from '../src/db/schema';
import { newToken, tokenHash } from '../src/modules/auth/identifier';
import { bookingFixture } from '../src/modules/event/booking/test-fixtures';
import { fields } from '../src/modules/person/test-fixtures';

export async function seedBookingLoad(count: number) {
	const fixture = await bookingFixture({ capacity: 500, account: true, audience: 'public' });
	const [paid] = await db
		.insert(ticketTypes)
		.values({
			eventId: fixture.event.id,
			name: 'Reserved',
			price: 20_000
		})
		.returning();
	const users = await inTransaction(async (tx) => {
		const householdsForLoad = await tx
			.insert(households)
			.values(Array.from({ length: count }, () => ({})))
			.returning({ id: households.id });
		const members = await tx
			.insert(people)
			.values(
				householdsForLoad.map(({ id }, index) => ({
					...fields,
					fullName: 'Load Member ' + (index + 1),
					householdId: id,
					homeBranchId: fixture.admin.branchId,
					email: 'load-' + index + '@example.test'
				}))
			)
			.returning({ id: people.id });
		const users = members.map(({ id }) => ({ id, token: newToken() }));
		await tx
			.insert(accounts)
			.values(users.map(({ id }) => ({ personId: id, passwordHash: 'fixture' })));
		const expiresAt = new Date(Date.now() + 43_200_000);
		await tx.insert(sessions).values(
			users.map(({ id, token }) => ({
				id: tokenHash(token),
				personId: id,
				expiresAt
			}))
		);
		return users;
	});
	return {
		eventId: fixture.event.id,
		sessionId: fixture.session.id,
		free: fixture.ticket.id,
		paid: paid.id,
		users
	};
}

export async function sampleBookingLoad(eventId: string) {
	const [row] = await db.$client`
		with held as (
			select b.session_id, p.id, p.ticket_type_id
			from bookings b join booking_people p on p.booking_id = b.id and p.deleted_at is null
			where b.event_id = ${eventId} and b.status in ('pending', 'confirmed') and b.deleted_at is null
		), expected as (
			select count(*)::int as n from held
		)
		select e.held_count, expected.n as live,
			not exists (
				select 1 from event_sessions s left join held h on h.session_id = s.id
				where s.event_id = e.id group by s.id having s.held_count <> count(h.id)
			) as sessions_match,
			not exists (
				select 1 from ticket_types t left join held h on h.ticket_type_id = t.id
				where t.event_id = e.id group by t.id having t.held_count <> count(h.id)
			) as tickets_match,
			not exists (
				select 1 from event_add_ons a left join booking_add_ons ba on ba.add_on_id = a.id and ba.deleted_at is null
				left join held h on h.id = ba.booking_person_id where a.event_id = e.id
				group by a.id having a.held_count <> count(h.id)
			) as add_ons_match
		from events e cross join expected where e.id = ${eventId}`;
	return row;
}
