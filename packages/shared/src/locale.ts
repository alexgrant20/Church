import { z } from 'zod';

export const locales = ['id', 'en', 'zh-Hans', 'zh-Hant'] as const;
export type Locale = (typeof locales)[number];
export const localeInput = z.object({ locale: z.enum(locales, 'error_invalid') });

function supported(tag: string): Locale | undefined {
	const [language, ...parts] = tag.toLowerCase().split('-');
	// Older Android versions still report Indonesian as "in".
	if (language === 'id' || language === 'in') return 'id';
	if (language === 'en') return 'en';
	if (language !== 'zh') return undefined;
	if (parts.includes('hans')) return 'zh-Hans';
	return ['hant', 'tw', 'hk', 'mo'].some((part) => parts.includes(part)) ? 'zh-Hant' : 'zh-Hans';
}

/** The first of a phone's preferred languages that is offered, otherwise Indonesian. */
export function pickLocale<T extends Locale>(
	preferred: readonly string[],
	offered: readonly T[]
): T | 'id' {
	for (const tag of preferred) {
		const match = offered.find((locale) => locale === supported(tag));
		if (match) return match;
	}
	return 'id';
}
