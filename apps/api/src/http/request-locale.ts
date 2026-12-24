import { locales, pickLocale, type Locale } from '@grii/shared';

/** The web app sends the language on screen here; anything unreadable counts as Indonesian. */
export function requestLocale(request: Request): Locale {
	const tags = request.headers.get('accept-language')?.split(',') ?? [];
	return pickLocale(
		tags.map((tag) => tag.split(';')[0].trim()),
		locales
	);
}
