import { settingDefinitions } from '@grii/shared';
import type { Tx } from '../../db/client';
import { ConflictError } from '../../errors';
import { getSetting, getSettingsByBranch } from '../settings/service';

type ServiceTime = { startsAt: Date; endsAt: Date };
type Window = { opensAt: Date; closesAt: Date };
const minute = 60_000;

export function checkInWindow(service: ServiceTime, opensMinutes: number): Window {
	return { opensAt: new Date(+service.startsAt - opensMinutes * minute), closesAt: service.endsAt };
}

export function isOpen(window: Window, now: Date) {
	return window.opensAt <= now && now < window.closesAt;
}

export function latestOpeningCandidate(now: Date) {
	return new Date(+now + settingDefinitions['checkIn.opensMinutes'].schema.maxValue! * minute);
}

export async function serviceWindow(service: ServiceTime & { branchId: string }) {
	return checkInWindow(service, await getSetting('checkIn.opensMinutes', service.branchId));
}

export async function assertOpen(service: ServiceTime & { branchId: string }, now?: Date) {
	if (!isOpen(await serviceWindow(service), now ?? new Date())) {
		throw new ConflictError('error_check_in_closed');
	}
}

export async function openWithWindows<T extends ServiceTime & { branchId: string }>(
	rows: T[],
	now: Date,
	tx?: Tx
) {
	const key = 'checkIn.opensMinutes';
	const minutes = await getSettingsByBranch(
		key,
		rows.map(({ branchId }) => branchId),
		tx
	);
	return rows
		.map((service) => ({
			service,
			window: checkInWindow(
				service,
				minutes.get(service.branchId) ?? settingDefinitions[key].default
			)
		}))
		.filter(({ window }) => isOpen(window, now));
}
