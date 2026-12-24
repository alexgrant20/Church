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

type Spot = { startsAt: Date | string; endsAt: Date | string };

/** Before and after of a service. A move that keeps the start is told as two ranges. */
export function formatMove(
	{ before, after, timezone }: { before: Spot; after: Spot; timezone: string },
	locale: TextLocale,
	year = false
) {
	const when = (at: Date | string) => formatWhen(at, timezone, locale, year);
	const clock = (at: Date | string) => when(at).slice(-5);
	const onlyEnd = when(before.startsAt) === when(after.startsAt);
	const show = (spot: Spot) => when(spot.startsAt) + (onlyEnd ? '–' + clock(spot.endsAt) : '');
	return { from: show(before), to: show(after) };
}
