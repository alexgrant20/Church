import { sql } from 'drizzle-orm';
import { db } from '../../../db/client';

type Snapshot = {
	branchId: string;
	timezone: string;
	position: number;
	placesAhead: number;
	ownPlaces: number;
	free: number;
	holds: { holdUntil: string; places: number }[];
};

export async function positionSnapshot(id: string) {
	// Separate aggregates preserve both booking ranks and attendee totals.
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
		)
		select e.branch_id as "branchId", br.timezone, line.position, line.places as "placesAhead",
			(select count(*)::int from booking_people where booking_id = t.id and deleted_at is null) as "ownPlaces",
			coalesce(least(e.quota - e.held_count, s.capacity - s.held_count), 2147483647)::int as free,
			coalesce((select json_agg(json_build_object('holdUntil', hold_until, 'places', places)) from holds), '[]') as holds
		from target t cross join line join events e on e.id = t.event_id
		join branches br on br.id = e.branch_id
		join event_sessions s on s.id = t.session_id`);
	return row;
}
