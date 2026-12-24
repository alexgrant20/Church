import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '../../../db/client';
import { people } from '../../../db/schema';
import type { BookingRow } from './repository';

export async function getBookingCustomer(tx: Tx, id: string) {
	const [row] = await tx
		.select({ name: people.fullName, email: people.email })
		.from(people)
		.where(and(eq(people.id, id), isNull(people.deletedAt)));
	return { name: row?.name ?? '', email: row?.email ?? '' };
}

export type BookingDetails = {
	event: string;
	session: string;
	timezone: string;
	currency: string;
	paid: number;
	/** One per person: their name if known, then their ticket and add-ons. */
	tickets: { name: string | null | undefined; items: string[] }[];
};

export const addOnText = (name: string, choice: string | null | undefined) =>
	choice ? name + ' (' + choice + ')' : name;

type DetailRow = Omit<BookingDetails, 'tickets'> & {
	id: string;
	personId: string | null;
	name: string | null;
	ticket: string | null;
	addOn: string | null;
	choice: string | null;
};

function ticketsOf(rows: DetailRow[]): BookingDetails['tickets'] {
	const attendees = Map.groupBy(
		rows.filter(({ personId }) => personId),
		({ personId }) => personId
	);
	return [...attendees.values()].map((lines) => ({
		name: lines[0].name,
		items: [
			lines[0].ticket!,
			...lines.flatMap(({ addOn, choice }) => (addOn ? [addOnText(addOn, choice)] : []))
		]
	}));
}

export async function bookingDetails(tx: Tx, bookings: BookingRow[]) {
	const ids = sql.join(
		bookings.map(({ id }) => sql`${id}::uuid`),
		sql`, `
	);
	// Group payments before joining attendees so extra rows cannot inflate the paid amount.
	const rows = await tx.execute<DetailRow>(sql`
		with paid as (
			select booking_id, sum(amount)::float8 as amount
			from payments where booking_id in (${ids}) and status = 'paid' and deleted_at is null group by booking_id
		)
		select b.id, e.title as event, s.name as session, branch.timezone,
			e.currency, coalesce(paid.amount, 0) as paid, p.id as "personId",
			coalesce(attendee.full_name, p.name) as name, t.name as ticket, a.name as "addOn", x.choice
		from bookings b join events e on e.id = b.event_id
		join event_sessions s on s.id = b.session_id and s.event_id = b.event_id
		join branches branch on branch.id = e.branch_id
		left join booking_people p on p.booking_id = b.id and p.deleted_at is null
		left join people attendee on attendee.id = p.person_id
		left join ticket_types t on t.id = p.ticket_type_id
		left join booking_add_ons x on x.booking_person_id = p.id and x.deleted_at is null
		left join event_add_ons a on a.id = x.add_on_id
		left join paid on paid.booking_id = b.id
		where b.id in (${ids}) and b.deleted_at is null order by p.id`);
	return new Map(
		[...Map.groupBy(rows, ({ id }) => id)].map(([id, group]) => [
			id,
			{ ...group[0], tickets: ticketsOf(group) }
		])
	);
}

export function rotateGuestTokens(tx: Tx, tokens: { id: string; hash: Buffer }[]) {
	if (!tokens.length) return;
	const values = sql.join(
		tokens.map(({ id, hash }) => sql`(${id}::uuid, ${hash}::bytea)`),
		sql`, `
	);
	return tx.execute(sql`
		update bookings b set previous_access_token_hash = b.access_token_hash,
		access_token_hash = next.hash, updated_at = statement_timestamp()
		from (values ${values}) next(id, hash)
		where b.id = next.id and b.booker_person_id is null and b.deleted_at is null`);
}
