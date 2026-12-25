import type { Locale } from '$lib/paraglide/runtime.js';
import { locale } from '$lib/utils/locale.svelte';
import { toast } from '../components/ui/sonner';
import { api, ApiError, call, errorText } from './api';

export async function chooseLocale(next: Locale) {
	const previous = locale.account;
	if (!previous) return locale.saveOnDevice(next);
	locale.account = next;
	try {
		await call(api.me.locale.put({ locale: next }), true);
	} catch (error) {
		if (error instanceof ApiError && error.status === 401) {
			// The session ended elsewhere, so this is a visitor's choice now.
			locale.account = null;
			return locale.saveOnDevice(next);
		}
		locale.account = previous;
		toast.error(errorText(error));
	}
}
