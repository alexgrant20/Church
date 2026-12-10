import { and, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { branches, serviceBranches, services } from '../../db/schema';

const fields = {
	id: services.id,
	name: services.name,
	startsAt: services.startsAt,
	endsAt: services.endsAt,
	branchId: services.branchId,
	branchName: branches.name,
	timezone: branches.timezone,
	templateId: services.templateId,
	walkInCount: services.walkInCount,
	expectedWalkInCount: services.expectedWalkInCount,
	preCheckIn: services.preCheckIn,
	preCheckInClosesAt: services.preCheckInClosesAt
};

export type BranchScope = 'all' | string[];

function hostOrParticipant(scope: BranchScope) {
	return scope === 'all'
		? undefined
		: or(inArray(services.branchId, scope), inArray(serviceBranches.branchId, scope));
}

function participantJoin(scope: BranchScope) {
	return scope === 'all'
		? sql`false`
		: and(
				eq(serviceBranches.serviceId, services.id),
				isNull(serviceBranches.deletedAt),
				inArray(serviceBranches.branchId, scope)
			);
}

function liveService(published: boolean) {
	return and(
		isNull(services.deletedAt),
		isNull(branches.deletedAt),
		published ? eq(services.status, 'published') : undefined
	);
}

export async function findService(
	id: string,
	options: {
		scope?: BranchScope;
		published?: boolean;
		hostOnly?: boolean;
		tx?: Tx;
		lock?: 'share' | 'update';
	} = {}
) {
	const { scope = 'all', published = true, hostOnly = false, tx, lock } = options;
	const query = (tx ?? db)
		.select({ ...fields, participantId: serviceBranches.branchId })
		.from(services)
		.innerJoin(branches, eq(branches.id, services.branchId))
		.leftJoin(serviceBranches, participantJoin(hostOnly ? 'all' : scope))
		.where(
			and(
				eq(services.id, id),
				liveService(published),
				hostOnly && scope !== 'all' ? inArray(services.branchId, scope) : hostOrParticipant(scope)
			)
		)
		.limit(1);
	const [row] = await (lock ? query.for(lock, { of: services }) : query);
	return row;
}

export type AttendanceService = Omit<
	NonNullable<Awaited<ReturnType<typeof findService>>>,
	'participantId'
>;

function upcoming(scope: BranchScope, now: Date, before?: Date) {
	return db
		.selectDistinct(fields)
		.from(services)
		.innerJoin(branches, eq(branches.id, services.branchId))
		.leftJoin(serviceBranches, participantJoin(scope))
		.where(
			and(
				liveService(true),
				hostOrParticipant(scope),
				gt(services.endsAt, now),
				before ? lte(services.startsAt, before) : undefined
			)
		)
		.orderBy(services.startsAt, services.id);
}

export function openingCandidates(scope: BranchScope, now: Date, before: Date) {
	return upcoming(scope, now, before);
}

export async function nextService(branchId: string, now: Date) {
	const [row] = await upcoming([branchId], now).limit(1);
	return row;
}
