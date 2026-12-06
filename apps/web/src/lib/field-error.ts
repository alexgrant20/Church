import { m } from '$lib/paraglide/messages.js';

type ErrorKey = Extract<keyof typeof m, `error_${string}`>;

function isErrorKey(key: string): key is ErrorKey {
	return key.startsWith('error_') && Object.hasOwn(m, key);
}

export function fieldError(key: string) {
	return isErrorKey(key) ? m[key]() : m.error_invalid();
}
