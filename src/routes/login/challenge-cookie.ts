import type { Cookies } from '@sveltejs/kit';
import { secureCookies } from '$lib/server/config';

export const CHALLENGE_COOKIE = 'otp_challenge';

export const setChallengeCookie = (cookies: Cookies, token: string) =>
	cookies.set(CHALLENGE_COOKIE, token, {
		path: '/',
		httpOnly: true,
		secure: secureCookies,
		sameSite: 'lax',
		maxAge: 10 * 60
	});
