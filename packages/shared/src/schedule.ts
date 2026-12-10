import { z } from 'zod';
import { branchUpdateInput } from './branch';

const text = (max: number) =>
	z
		.string('error_required')
		.trim()
		.min(1, 'error_required')
		.max(max, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid');
const name = text(100);
const language = z.enum(['id', 'en', 'zh'], 'error_invalid');
const location = text(150).nullish();
const date = z.iso.date('error_invalid');
const time = z.iso.time({ precision: -1, error: 'error_invalid' });
const updatedAt = branchUpdateInput.shape.updatedAt;

export const templateInput = z
	.object({
		name,
		weekday: z
			.number('error_invalid')
			.int('error_invalid')
			.min(0, 'error_invalid')
			.max(6, 'error_invalid'),
		startTime: time,
		durationMinutes: z
			.number('error_invalid')
			.int('error_invalid')
			.min(15, 'error_invalid')
			.max(480, 'error_invalid'),
		language,
		location
	})
	.refine(
		({ startTime, durationMinutes }) => {
			const [hours, minutes] = startTime.split(':').map(Number);
			return hours * 60 + minutes + durationMinutes <= 24 * 60;
		},
		{ path: ['durationMinutes'], message: 'error_invalid' }
	);

const serviceFields = z.object({
	name,
	date,
	startTime: time,
	endTime: time,
	language,
	location,
	worshipLeader: text(150).nullish(),
	speakerPersonId: z.uuid('error_invalid').nullish(),
	visitingSpeakerName: text(150).nullish(),
	visitingSpeakerChurch: text(150).nullish(),
	jointBranchIds: z.array(z.uuid('error_invalid'), 'error_invalid').optional()
});

function validateService(value: Partial<z.output<typeof serviceFields>>, ctx: z.RefinementCtx) {
	if (value.startTime && value.endTime && value.endTime <= value.startTime) {
		ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'error_invalid' });
	}
	if (value.speakerPersonId && value.visitingSpeakerName) {
		ctx.addIssue({ code: 'custom', path: ['visitingSpeakerName'], message: 'error_invalid' });
	}
}

export const serviceInput = serviceFields.superRefine(validateService);
export const servicePatch = serviceFields
	.partial()
	.extend({
		updatedAt,
		preCheckIn: z.boolean('error_invalid').optional(),
		preCheckInClosesAt: z.iso
			.datetime({ offset: true, error: 'error_invalid' })
			.nullable()
			.optional()
	})
	.superRefine(validateService);

export const sermonInput = z.object({
	sermonTitle: text(200).nullish(),
	biblePassage: text(200).nullish(),
	summary: z
		.string('error_invalid')
		.max(100_000, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid')
		.nullish()
});

export const rangeQuery = z
	.object({ from: date, to: date })
	.refine(({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 98 * 86_400_000, {
		path: ['to'],
		message: 'error_invalid'
	});
