import { serviceInput, servicePatch } from '@grii/shared';
import type { z } from 'zod';
import { parseDateTime } from '@internationalized/date';
import { api, call } from '$lib/api/api';
import { serviceClock } from '$lib/components/service-format';
import { issueFields } from '$lib/utils/form';
import { branchDate } from './schedule';
import type { GridService } from './schedule-api';

export function serviceTimes(service: GridService | null, timezone: string) {
	return service
		? {
				date: branchDate(service.startsAt, timezone),
				startTime: serviceClock(service.startsAt, timezone),
				endTime: serviceClock(service.endsAt, timezone)
			}
		: { date: branchDate(new Date(), timezone), startTime: '08:00', endTime: '10:00' };
}

export function preCheckInClose(date: string, time: string, timezone: string) {
	return time
		? parseDateTime(date + 'T' + time)
				.toDate(timezone)
				.toISOString()
		: null;
}

export async function saveServiceDraft(
	branchId: string,
	service: GridService | null,
	fields: Omit<z.input<typeof serviceInput>, 'language'> & {
		language: string;
		preCheckIn?: boolean;
		preCheckInClosesAt?: string | null;
	}
) {
	if (!service) {
		const parsed = serviceInput.safeParse(fields);
		if (!parsed.success) return issueFields(parsed.error);
		await call(api.branches({ id: branchId }).services.post(parsed.data));
		return;
	}
	const times = serviceTimes(service, service.timezone);
	const sameTimes =
		fields.date === times.date &&
		fields.startTime === times.startTime &&
		fields.endTime === times.endTime;
	const parsed = servicePatch.safeParse({
		...fields,
		updatedAt: new Date(service.updatedAt).toISOString(),
		...(sameTimes && { date: undefined, startTime: undefined, endTime: undefined }),
		...(fields.speakerPersonId === service.speaker?.personId && { speakerPersonId: undefined })
	});
	if (!parsed.success) return issueFields(parsed.error);
	await call(api.services({ id: service.id }).patch(parsed.data));
}
