import { getLocale } from '$lib/paraglide/runtime.js';
import { serviceLanguage } from '$lib/components/service-format';

export function languageOptions() {
	return (['id', 'en', 'zh'] as const).map((value) => ({ value, label: serviceLanguage(value) }));
}

export function weekdayLabel(day: number) {
	return new Intl.DateTimeFormat(getLocale(), { weekday: 'long', timeZone: 'UTC' }).format(
		new Date(Date.UTC(2026, 0, 4 + day))
	);
}
