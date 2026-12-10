import { beforeEach, expect, test } from 'bun:test';
import { db } from './client';
import { resetDb } from './test-setup';

const sql = db.$client;
beforeEach(resetDb);

async function fixture() {
	const [branch] = await sql`insert into branches (code, name, address_line, city, timezone)
		values ('JKT', 'Central', 'Main Street', 'Jakarta', 'Asia/Jakarta') returning id`;
	const [household] = await sql`insert into households default values returning id`;
	const [person] = await sql`insert into people (full_name, sex, birth_date, address_line,
		country_code, province_code, city_code, home_branch_id, household_id, household_relation)
		values ('Alex', 'male', '1980-01-01', 'Main Street', 'ID', '31', '31.71',
		${branch.id}, ${household.id}, 'head') returning id`;
	const [event] = await sql`insert into events (branch_id, title, description, location, currency,
		booking_opens_at, booking_closes_at) values (${branch.id}, 'Retreat', '', 'Hall', 'IDR',
		now(), now() + interval '1 day') returning id`;
	const [session] = await sql`insert into event_sessions (event_id, name, starts_at, ends_at)
		values (${event.id}, 'Morning', now(), now() + interval '1 hour') returning id`;
	const [ticket] = await sql`insert into ticket_types (event_id, name, price)
		values (${event.id}, 'General', 0) returning id`;
	return {
		book: (code: string, channel = 'online', booker: string | null = person.id) =>
			sql`insert into bookings (event_id, session_id, booker_person_id, channel, status, total, ticket_code)
				values (${event.id}, ${session.id}, ${booker}, ${channel}, 'pending', 0, ${code}) returning id`,
		addPerson: (bookingId: string, unique: boolean) =>
			sql`insert into booking_people (booking_id, event_id, person_id, ticket_type_id, price, unique_person)
				values (${bookingId}, ${event.id}, ${person.id}, ${ticket.id}, 0, ${unique}) returning id`
	};
}

test('one-per-event applies only to live people marked unique', async () => {
	const { book, addPerson } = await fixture();
	const [first] = await book('ABCDEFGH');
	const [second] = await book('ABCDEFGJ');
	const [line] = await addPerson(first.id, true);
	await expect(addPerson(second.id, true)).rejects.toMatchObject({
		code: '23505',
		constraint_name: 'booking_people_one_per_event'
	});
	expect(await addPerson(second.id, false)).toHaveLength(1);
	await sql`update booking_people set deleted_at = now() where id = ${line.id}`;
	expect(await addPerson(second.id, true)).toHaveLength(1);
});

test('live ticket codes are unique', async () => {
	const { book } = await fixture();
	await book('ABCDEFGH');
	await expect(book('ABCDEFGH')).rejects.toMatchObject({ code: '23505' });
});

test('online bookings require a booker or guest email, while counter bookings allow neither', async () => {
	const { book } = await fixture();
	await expect(book('ABCDEFGH', 'online', null)).rejects.toMatchObject({ code: '23514' });
	expect(await book('ABCDEFGH', 'counter', null)).toHaveLength(1);
});
