import { serviceInput, servicePatch } from '@grii/shared';
import type { z } from 'zod';
import { parseDateTime } from '@internationalized/date';
import { api, ApiError, call } from '$lib/api/api';
import { serviceDay, staffServiceHours } from '$lib/components/service-format';
import { m } from '$lib/paraglide/messages.js';
import { fieldError } from '$lib/utils/field-error';
import { issueFields, type FieldErrors } from '$lib/utils/form';
import { formatClock } from '$lib/utils/locale';
import { branchDate } from './schedule';
import type { GridService } from './schedule-api';

export function serviceTimes(service: GridService | null, timezone: string) {
	return service
		? {
				date: branchDate(service.startsAt, timezone),
				startTime: formatClock(service.startsAt, timezone),
				endTime: formatClock(service.endsAt, timezone)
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

export function serviceSaveProblem(
	error: unknown,
	branchZone: string
): { errors?: FieldErrors; clash?: string; failure?: string } {
	if (error instanceof ApiError && error.clash) {
		const { branchName, serviceName, startsAt, endsAt, timezone } = error.clash;
		const time = staffServiceHours(startsAt, endsAt, timezone, branchZone);
		return { clash: m.speaker_clash({ branch: branchName, service: serviceName, time }) };
	}
	if (error instanceof ApiError && error.fields) return { errors: error.fields };
	const conflict = error instanceof ApiError && error.status === 409;
	return { failure: conflict ? fieldError(error.code) : m.service_save_error() };
}

export function serviceContext(service: GridService, timezone: string, branchZone: string) {
	return m.service_date_time({
		date: serviceDay(service.startsAt, timezone, true),
		time: staffServiceHours(service.startsAt, service.endsAt, timezone, branchZone)
	});
}
