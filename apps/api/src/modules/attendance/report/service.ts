import { branchParams, staffListQuery } from '@grii/shared';
import { NotFoundError } from '../../../errors';
import { todayIn } from '../../member/access';
import type { Actor } from '../../scope/actor';
import { assertBranchInScope, getReadableBranchIds } from '../../scope/scope';
import { checkInPersonView } from '../person-view';
import { findService } from '../service-repository';
import {
	attendanceByHomeBranch,
	countPreCheckIns,
	gridAttendanceCounts,
	nameRows
} from './repository';

async function readableService(actor: Actor, id: string) {
	branchParams.parse({ id });
	const service = await findService(id, { scope: getReadableBranchIds(actor), published: false });
	if (!service) throw new NotFoundError();
	return service;
}

export async function serviceAttendance(actor: Actor, id: string) {
	const service = await readableService(actor, id);
	const [byHomeBranch, picks] = await Promise.all([
		attendanceByHomeBranch(id),
		service.preCheckIn ? countPreCheckIns(id) : null
	]);
	const checkedIn = byHomeBranch.reduce((total, row) => total + row.count, 0);
	const walkIns = service.walkInCount;
	return {
		service: {
			id,
			name: service.name,
			branchId: service.branchId,
			branchName: service.branchName,
			timezone: service.timezone,
			startsAt: service.startsAt.toISOString()
		},
		checkedIn,
		walkIns,
		total: checkedIn + walkIns,
		expected: picks === null ? null : picks + service.expectedWalkInCount,
		expectedWalkIns: service.expectedWalkInCount,
		byHomeBranch
	};
}

export async function attendanceNames(
	actor: Actor,
	id: string,
	cursor?: string,
	pageLimit?: number
) {
	const service = await readableService(actor, id);
	const query = staffListQuery.parse({ cursor, limit: pageLimit });
	const limit = Math.min(query.limit, 100);
	const date = todayIn(service.timezone);
	const rows = await nameRows(id, date, limit + 1, query.cursor);
	const page = rows.slice(0, limit);
	const items = page.map((person) => ({
		...checkInPersonView(person),
		method: person.method!,
		checkedInAt: person.checkedInAt!.toISOString()
	}));
	return { items, nextCursor: rows.length > limit ? page[limit - 1].attendanceId : null };
}

export async function gridHeadCounts(actor: Actor, branchId: string, serviceIds: string[]) {
	assertBranchInScope(actor, branchId);
	const rows = serviceIds.length ? await gridAttendanceCounts(branchId, serviceIds) : [];
	return new Map(rows.map(({ serviceId, headCount }) => [serviceId, headCount]));
}
