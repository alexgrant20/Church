import { expect, test } from 'bun:test';
import { rangeQuery, serviceInput, templateInput } from './schedule';

const service = {
	name: 'Worship',
	date: '2027-02-07',
	startTime: '08:00',
	endTime: '10:00',
	language: 'en'
};

test('services end after they start', () => {
	expect(serviceInput.safeParse({ ...service, endTime: '08:00' }).error?.issues).toContainEqual(
		expect.objectContaining({ path: ['endTime'], message: 'error_invalid' })
	);
});

test('a service accepts only one kind of speaker', () => {
	expect(
		serviceInput.safeParse({
			...service,
			speakerPersonId: crypto.randomUUID(),
			visitingSpeakerName: 'Guest'
		}).error?.issues
	).toContainEqual(
		expect.objectContaining({ path: ['visitingSpeakerName'], message: 'error_invalid' })
	);
});

test('grid ranges are limited to 98 days', () => {
	expect(
		rangeQuery.safeParse({ from: '2027-01-01', to: '2027-04-10' }).error?.issues
	).toContainEqual(expect.objectContaining({ path: ['to'], message: 'error_invalid' }));
});

test('templates may end at midnight but cannot extend past it', () => {
	const fields = { name: 'Evening worship', weekday: 6, startTime: '23:30', language: 'en' };
	expect(templateInput.safeParse({ ...fields, durationMinutes: 30 }).success).toBe(true);
	const result = templateInput.safeParse({ ...fields, durationMinutes: 31 });
	expect(result.error?.issues).toEqual([
		expect.objectContaining({ path: ['durationMinutes'], message: 'error_invalid' })
	]);
});
