import { fromDate, parseDateTime, toCalendarDateTime } from '@internationalized/date';
import type { StaffEvent } from './setup-api';

export function localDateTime(value: string | Date | undefined, timezone: string) {
	if (!value) return '';
	return toCalendarDateTime(fromDate(new Date(value), timezone))
		.toString()
		.replace(/:00$/, '');
}

export function instant(value: string, timezone: string) {
	if (!value) return '';
	try {
		return parseDateTime(value).toDate(timezone).toISOString();
	} catch {
		return '';
	}
}

export function numberOrNull(value: string) {
	return value.trim() ? Number(value) : null;
}

export function eventDraft(event: StaffEvent | undefined, branchId: string, timezone: string) {
	return {
		branchId,
		title: event?.title ?? '',
		description: event?.description ?? '',
		location: event?.location ?? '',
		audience: event?.audience ?? 'public',
		quota: event?.quota?.toString() ?? '',
		maxPeoplePerBooking: String(event?.maxPeoplePerBooking ?? 10),
		oneBookingPerPerson: event?.oneBookingPerPerson ?? true,
		namesRequired: event?.namesRequired ?? true,
		askAddress: event?.askAddress ?? false,
		alsoBranchIds: event?.alsoBranchIds ?? [],
		bookingOpensAt: localDateTime(event?.bookingOpensAt, timezone),
		bookingClosesAt: localDateTime(event?.bookingClosesAt, timezone)
	};
}

export type EventDraft = ReturnType<typeof eventDraft>;
