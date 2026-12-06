import type { Cookie } from 'elysia';
import { config } from '../config';

export function cookieToken(cookie: Cookie<unknown>): string {
	return typeof cookie.value === 'string' ? cookie.value : '';
}

export function setAuthCookie(cookie: Cookie<unknown>, value: string, maxAge: number) {
	cookie.set({
		value,
		maxAge,
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: config.NODE_ENV === 'production'
	});
}
