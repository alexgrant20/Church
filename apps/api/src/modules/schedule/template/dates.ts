export function shiftToWeekday(localDate: string, fromWeekday: number, toWeekday: number) {
	const date = new Date(localDate + 'T00:00:00Z');
	date.setUTCDate(date.getUTCDate() + toWeekday - fromWeekday);
	return date.toISOString().slice(0, 10);
}

export function shiftGeneratedUntil(
	generatedUntil: string,
	fromWeekday: number,
	toWeekday: number
) {
	const date = new Date(generatedUntil + 'T00:00:00Z');
	const daysSinceLastDraft = (date.getUTCDay() - fromWeekday + 7) % 7;
	const lastDraft = shiftToWeekday(generatedUntil, daysSinceLastDraft, 0);
	return shiftToWeekday(lastDraft, fromWeekday, toWeekday);
}
