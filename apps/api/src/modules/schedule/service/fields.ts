import { serviceInput, servicePatch } from '@grii/shared';
import type { z } from 'zod';
import type { Tx } from '../../../db/client';
import { ConflictError, ValidationError } from '../../../errors';
import { localTimes, type lockService, type ServiceRow } from './repository';

export type CreateInput = z.output<typeof serviceInput>;
export type PatchInput = z.output<typeof servicePatch>;

export function checkVersion(before: ServiceRow, updatedAt: string) {
	if (before.updatedAt.getTime() !== Date.parse(updatedAt)) throw new ConflictError();
}

export function speakerFields(input: Partial<CreateInput>, before?: ServiceRow) {
	const speakerPersonId =
		input.speakerPersonId === undefined
			? input.visitingSpeakerName
				? null
				: (before?.speakerPersonId ?? null)
			: input.speakerPersonId;
	const visitingSpeakerName =
		input.visitingSpeakerName === undefined
			? speakerPersonId
				? null
				: (before?.visitingSpeakerName ?? null)
			: input.visitingSpeakerName;
	const visitingSpeakerChurch = visitingSpeakerName
		? input.visitingSpeakerChurch === undefined
			? (before?.visitingSpeakerChurch ?? null)
			: input.visitingSpeakerChurch
		: null;
	return { speakerPersonId, visitingSpeakerName, visitingSpeakerChurch };
}

export async function serviceTimes(
	tx: Tx,
	timezone: string,
	date: string,
	start: string,
	end: string
) {
	const times = await localTimes(tx, timezone, date, start, end);
	const duration = (times.endsAt.getTime() - times.startsAt.getTime()) / 60_000;
	if (start >= end || duration < 15 || duration > 480)
		throw new ValidationError({ endTime: 'error_invalid' });
	return times;
}

export function editableFields(input: Partial<CreateInput>) {
	const { name, language, location, worshipLeader } = input;
	return Object.fromEntries(
		Object.entries({ name, language, location, worshipLeader }).filter(
			([, value]) => value !== undefined
		)
	) as Partial<ServiceRow>;
}

export async function resolvePatch(
	tx: Tx,
	row: NonNullable<Awaited<ReturnType<typeof lockService>>>,
	patch: PatchInput
) {
	const before = row.service;
	const times: { startsAt?: Date; endsAt?: Date } =
		patch.date || patch.startTime || patch.endTime
			? await serviceTimes(
					tx,
					row.timezone,
					patch.date ?? row.localDate,
					patch.startTime ?? row.startTime,
					patch.endTime ?? row.endTime
				)
			: {};
	const speaker = speakerFields(patch, before);
	const status = speaker.speakerPersonId || speaker.visitingSpeakerName ? before.status : 'draft';
	return {
		...editableFields(patch),
		...times,
		...speaker,
		status,
		...(patch.preCheckIn === undefined ? {} : { preCheckIn: patch.preCheckIn }),
		...(patch.preCheckInClosesAt === undefined
			? {}
			: {
					preCheckInClosesAt: patch.preCheckInClosesAt ? new Date(patch.preCheckInClosesAt) : null
				})
	};
}
