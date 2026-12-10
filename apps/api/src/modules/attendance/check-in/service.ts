import {
	branchParams,
	checkInInput,
	type MemberServiceCheckIn,
	type OpenService
} from '@grii/shared';
import { inTransaction } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { branchByCode, listPublicBranches } from '../../bulletin/service';
import type { Actor } from '../../scope/actor';
import { preCheckInView } from '../pre-check-in/service';
import {
	findService,
	nextService,
	openingCandidates,
	type AttendanceService
} from '../service-repository';
import {
	assertOpen,
	isOpen,
	latestOpeningCandidate,
	openWithWindows,
	serviceWindow
} from '../window';
import { memberBranchId, memberHousehold } from './repository';
import { verifyHousehold } from './household';
import { recordCheckIns } from './write';

function serviceView({ id, name, startsAt, endsAt, branchName, timezone }: AttendanceService) {
	return {
		id,
		name,
		startsAt: startsAt.toISOString(),
		endsAt: endsAt.toISOString(),
		branchName,
		timezone
	};
}

function windowView({ opensAt, closesAt }: Awaited<ReturnType<typeof serviceWindow>>) {
	return { opensAt: opensAt.toISOString(), closesAt: closesAt.toISOString() };
}

export async function openServices(branchId: string, now = new Date()): Promise<OpenService[]> {
	branchParams.parse({ id: branchId });
	const rows = await openingCandidates([branchId], now, latestOpeningCandidate(now));
	return (await openWithWindows(rows, now)).map(({ service, window }) => ({
		...serviceView(service),
		...windowView(window)
	}));
}

export function checkInBranches({ q, cursor }: { q?: string; cursor?: string }) {
	return listPublicBranches({ search: q, cursor });
}

export async function openServicesByCode(code: string) {
	return openServices((await branchByCode(code)).id);
}

export async function checkIn(actor: Actor, input: unknown, now?: Date) {
	const { serviceId, personIds, method } = checkInInput.parse(input);
	return inTransaction(async (tx) => {
		const service = await findService(serviceId, { tx, lock: 'share' });
		if (!service) throw new NotFoundError();
		await assertOpen(service, now);
		await verifyHousehold(tx, actor, serviceId, personIds);
		return recordCheckIns(tx, actor, service, [...new Set(personIds)], method);
	});
}

async function card(
	actor: Actor,
	service: AttendanceService,
	now: Date,
	knownWindow?: Awaited<ReturnType<typeof serviceWindow>>
): Promise<MemberServiceCheckIn> {
	const [window, household] = await Promise.all([
		knownWindow ?? serviceWindow(service),
		memberHousehold(actor.personId, service.id)
	]);
	const preCheckIn = await preCheckInView(
		service,
		household.map(({ personId }) => personId),
		now
	);
	return {
		service: serviceView(service),
		...windowView(window),
		open: isOpen(window, now),
		household,
		preCheckIn
	};
}

export async function myCheckInCard(actor: Actor, now = new Date()) {
	const branchId = await memberBranchId(actor.personId);
	if (!branchId) return null;
	const candidates = await openingCandidates([branchId], now, latestOpeningCandidate(now));
	const [active] = await openWithWindows(candidates, now);
	if (active) return card(actor, active.service, now, active.window);
	const next = await nextService(branchId, now);
	return next ? card(actor, next, now) : null;
}

export async function memberServiceCheckIn(actor: Actor, id: string, now = new Date()) {
	branchParams.parse({ id });
	const service = await findService(id);
	if (!service) throw new NotFoundError();
	return card(actor, service, now);
}
