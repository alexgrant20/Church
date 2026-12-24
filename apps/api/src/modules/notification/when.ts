export type TextLocale = 'id' | 'en';

/** Day first with a colon in the time, in every language, as the design rules ask. */
export function formatWhen(
	value: Date | string,
	timeZone: string,
	locale: TextLocale,
	year = false
) {
	const format = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone
	});
	const parts = Object.fromEntries(
		format.formatToParts(new Date(value)).map(({ type, value }) => [type, value])
	);
	const day = [parts.day, parts.month, ...(year ? [parts.year] : [])].join(' ');
	return `${parts.weekday}, ${day}, ${parts.hour}:${parts.minute}`;
}
