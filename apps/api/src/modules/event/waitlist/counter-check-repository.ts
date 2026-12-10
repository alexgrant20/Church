import { sql } from 'drizzle-orm';
import type { Tx } from '../../../db/client';

export async function repairCounters(tx: Tx, eventId: string) {
	return tx.execute<{ id: string; entity: string; before: number; after: number }>(sql`
		with attendees as materialized (
			select p.id, p.ticket_type_id, b.session_id
			from bookings b join booking_people p on p.booking_id = b.id and p.deleted_at is null
			where b.event_id = ${eventId} and b.status in ('pending', 'confirmed') and b.deleted_at is null
		), event_total as (select count(*)::int as n from attendees),
		sessions as (select session_id, count(*)::int as n from attendees group by session_id),
		tickets as (select ticket_type_id, count(*)::int as n from attendees group by ticket_type_id),
		extras as (
			select a.add_on_id, count(*)::int as n from attendees p
			join booking_add_ons a on a.booking_person_id = p.id and a.deleted_at is null group by a.add_on_id
		), fixed_event as (
			update events e set held_count = t.n from event_total t
			where e.id = ${eventId} and e.held_count <> t.n returning e.id, old.held_count as before, new.held_count as after
		), fixed_sessions as (
			update event_sessions s set held_count = coalesce(n.n, 0)
			from event_sessions base left join sessions n on n.session_id = base.id
			where s.id = base.id and s.event_id = ${eventId} and s.held_count <> coalesce(n.n, 0) returning s.id, old.held_count as before, new.held_count as after
		), fixed_tickets as (
			update ticket_types t set held_count = coalesce(n.n, 0)
			from ticket_types base left join tickets n on n.ticket_type_id = base.id
			where t.id = base.id and t.event_id = ${eventId} and t.held_count <> coalesce(n.n, 0) returning t.id, old.held_count as before, new.held_count as after
		), fixed_extras as (
			update event_add_ons a set held_count = coalesce(n.n, 0)
			from event_add_ons base left join extras n on n.add_on_id = base.id
			where a.id = base.id and a.event_id = ${eventId} and a.held_count <> coalesce(n.n, 0) returning a.id, old.held_count as before, new.held_count as after
		)
		select 'event' as entity, * from fixed_event
		union all select 'event_session', * from fixed_sessions
		union all select 'ticket_type', * from fixed_tickets
		union all select 'event_add_on', * from fixed_extras`);
}
