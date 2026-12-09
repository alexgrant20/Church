import { and, eq, gt, isNull, sql, type SQL } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { branches, services, serviceTemplates } from '../../../db/schema';
import type { Actor } from '../../scope/actor';
import { writableBranches } from '../branch-repository';

type Template = typeof serviceTemplates.$inferSelect;
type TemplateFields = Pick<
	Template,
	'name' | 'weekday' | 'startTime' | 'durationMinutes' | 'language' | 'location'
>;

export function dayBeforeToday(timezone: string) {
	return sql`(now() at time zone ${timezone})::date - 1`;
}

export function listTemplates(actor: Actor, branchId: string, limit: number, cursor?: string) {
	return db
		.select({
			id: serviceTemplates.id,
			name: serviceTemplates.name,
			weekday: serviceTemplates.weekday,
			startTime: serviceTemplates.startTime,
			durationMinutes: serviceTemplates.durationMinutes,
			language: serviceTemplates.language,
			location: serviceTemplates.location
		})
		.from(serviceTemplates)
		.where(
			and(
				writableBranches(actor, serviceTemplates.branchId),
				eq(serviceTemplates.branchId, branchId),
				isNull(serviceTemplates.deletedAt),
				cursor ? gt(serviceTemplates.id, cursor) : undefined
			)
		)
		.orderBy(serviceTemplates.id)
		.limit(limit + 1);
}

export async function lockTemplate(tx: Tx, actor: Actor, id: string) {
	const [row] = await tx
		.select({ template: serviceTemplates, timezone: branches.timezone })
		.from(serviceTemplates)
		.innerJoin(branches, eq(branches.id, serviceTemplates.branchId))
		.where(
			and(
				eq(serviceTemplates.id, id),
				isNull(serviceTemplates.deletedAt),
				isNull(branches.deletedAt),
				writableBranches(actor, serviceTemplates.branchId)
			)
		)
		.for('update', { of: serviceTemplates });
	return row;
}

export async function insertTemplate(
	tx: Tx,
	branchId: string,
	timezone: string,
	fields: TemplateFields
) {
	const [template] = await tx
		.insert(serviceTemplates)
		.values({
			...fields,
			branchId,
			generatedUntil: dayBeforeToday(timezone)
		})
		.returning();
	return template;
}

export async function updateTemplate(
	tx: Tx,
	before: Template,
	fields: Partial<TemplateFields & Pick<Template, 'deletedAt'> & { generatedUntil: SQL }>
) {
	const [template] = await tx
		.update(serviceTemplates)
		.set(fields)
		.where(eq(serviceTemplates.id, before.id))
		.returning();
	return template;
}

function untouchedFuture(template: Template) {
	return and(
		eq(services.templateId, template.id),
		eq(services.branchId, template.branchId),
		eq(services.status, 'draft'),
		eq(services.edited, false),
		isNull(services.deletedAt),
		sql`${services.startsAt} > now()`
	);
}

const draftFields = {
	id: services.id,
	name: services.name,
	language: services.language,
	location: services.location,
	startsAt: services.startsAt,
	endsAt: services.endsAt
};

export async function updateDrafts(tx: Tx, before: Template, after: Template, timezone: string) {
	const condition = untouchedFuture(before);
	const oldRows = await tx
		.select(draftFields)
		.from(services)
		.where(condition)
		.orderBy(services.id)
		.for('update');
	if (!oldRows.length) return [];
	const oldById = new Map(oldRows.map((row) => [row.id, row]));
	const startsAt = draftStart(
		sql`(${services.startsAt} at time zone ${timezone})::date`,
		sql`${after.startTime}::time`,
		sql`${timezone}`
	);
	const newRows = await tx
		.update(services)
		.set({
			name: after.name,
			language: after.language,
			location: after.location,
			startsAt,
			endsAt: sql`(${startsAt}) + make_interval(mins => ${after.durationMinutes})`
		})
		.where(condition)
		.returning(draftFields);
	return newRows.map((row) => ({ before: oldById.get(row.id)!, after: row }));
}

export function removeDrafts(tx: Tx, template: Template, deletedAt: Date) {
	return tx
		.update(services)
		.set({ deletedAt })
		.where(untouchedFuture(template))
		.returning({ id: services.id });
}

export function draftStart(localDate: SQL, startTime: SQL, timezone: SQL) {
	return sql`(${localDate} + ${startTime}) at time zone ${timezone}`;
}

export async function generateDrafts(tx: Tx, id?: string) {
	// Lock eligible templates before reading the watermark so concurrent runs cannot generate the same dates.
	return tx.execute<
		Pick<typeof services.$inferSelect, 'id' | 'name' | 'language' | 'location'> & {
			branchId: string;
			templateId: string;
			startsAt: string;
			endsAt: string;
		}
	>(sql`
		with targets as materialized (
			select t.*, b.timezone, (now() at time zone b.timezone)::date as today
			from service_templates t join branches b on b.id = t.branch_id
			where t.deleted_at is null and b.deleted_at is null
				and t.generated_until < (now() at time zone b.timezone)::date + 90
				${id ? sql`and t.id = ${id}` : sql``}
			order by t.id for update of t
		), watermark as (
			update service_templates t set generated_until = targets.today + 90
			from targets where t.id = targets.id
		)
		insert into services (branch_id, template_id, name, starts_at, ends_at, language, location)
		select t.branch_id, t.id, t.name, times.starts_at,
			times.starts_at + make_interval(mins => t.duration_minutes), t.language, t.location
		from targets t
		cross join lateral generate_series(greatest(t.generated_until + 1, t.today)::timestamp,
			(t.today + 90)::timestamp, interval '1 day') as d(day)
		cross join lateral (select ${draftStart(sql`d.day::date`, sql`t.start_time`, sql`t.timezone`)} as starts_at) times
		where extract(dow from d.day) = t.weekday and times.starts_at > now()
		returning id, name, language, location, branch_id as "branchId", template_id as "templateId",
			starts_at as "startsAt", ends_at as "endsAt"
	`);
}
