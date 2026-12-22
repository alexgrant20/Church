import { sql } from 'drizzle-orm';
import { db } from '../../../db/client';

type Hold = { holdUntil: string; places: number };
type Snapshot = {
	branchId: string;
	timezone: string;
	position: number;
	placesAhead: number;
	ownPlaces: number;
	free: number;
	holds: Hold[];
	parts: { placesAhead: number; ownPlaces: number; free: number; holds: Hold[] }[];
};

export async function positionSnapshot(id: string) {
	// Separate aggregates preserve booking ranks, attendee totals and each ticket or add-on limit.
	const [row] = await db.execute<Snapshot>(sql`
		with target as (
			select b.* from bookings b where b.id = ${id} and b.status = 'waitlisted' and b.deleted_at is null
		), line as (
			select count(distinct b.id)::int + 1 as position, count(p.id)::int as places
			from target t join bookings b on b.session_id = t.session_id
				and (b.created_at, b.id) < (t.created_at, t.id) and b.status = 'waitlisted' and b.deleted_at is null
			left join booking_people p on p.booking_id = b.id and p.deleted_at is null
		), holds as (
			select b.hold_until, count(p.id)::int as places
			from target t join bookings b on b.session_id = t.session_id and b.status = 'pending' and b.deleted_at is null
			join booking_people p on p.booking_id = b.id and p.deleted_at is null
			where b.hold_until is not null group by b.hold_until
		), needs as (
			select b.id, b.status, b.hold_until, b.created_at, part.id as part_id
			from target t join bookings b on b.event_id = t.event_id and b.status in ('waitlisted', 'pending')
				and b.deleted_at is null and (b.created_at <= t.created_at or b.status = 'pending')
			join booking_people p on p.booking_id = b.id and p.deleted_at is null
			cross join lateral (
				select p.ticket_type_id as id
				union all select a.add_on_id from booking_add_ons a
					where a.booking_person_id = p.id and a.deleted_at is null
			) part
		), own as (
			select n.part_id, count(*)::int as places from needs n join target t on t.id = n.id group by n.part_id
		), limits as (
			select id, quota - held_count as free from ticket_types where quota is not null
			union all select id, stock - held_count from event_add_ons where stock is not null
		), part_holds as (
			select part_id, hold_until, count(*)::int as places from needs
			where status = 'pending' and hold_until is not null group by part_id, hold_until
		), parts as (
			select json_build_object('ownPlaces', own.places, 'free', limits.free,
				'placesAhead', (select count(*)::int from needs n join target t on (n.created_at, n.id) < (t.created_at, t.id)
					where n.part_id = own.part_id and n.status = 'waitlisted'),
				'holds', coalesce((select json_agg(json_build_object('holdUntil', hold_until, 'places', places))
					from part_holds h where h.part_id = own.part_id), '[]')) as part
			from own join limits on limits.id = own.part_id
		)
		select e.branch_id as "branchId", br.timezone, line.position, line.places as "placesAhead",
			(select count(*)::int from booking_people where booking_id = t.id and deleted_at is null) as "ownPlaces",
			coalesce(least(e.quota - e.held_count, s.capacity - s.held_count), 2147483647)::int as free,
			coalesce((select json_agg(json_build_object('holdUntil', hold_until, 'places', places)) from holds), '[]') as holds,
			coalesce((select json_agg(part) from parts), '[]') as parts
		from target t cross join line join events e on e.id = t.event_id
		join branches br on br.id = e.branch_id
		join event_sessions s on s.id = t.session_id`);
	return row;
}
