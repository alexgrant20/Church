import { Elysia } from 'elysia';
import { UnauthorizedError } from '../errors';
import { sessionActor, sessionLifetimeSeconds } from '../modules/auth/session';
import { cookieToken, setAuthCookie } from './auth-cookie';

export const actorPlugin = new Elysia({ name: 'actor' }).derive(
	{ as: 'scoped' },
	async ({ cookie: { grii_session }, server, request }) => {
		const ip = server?.requestIP(request)?.address ?? '';
		const token = cookieToken(grii_session);
		const identity = token ? await sessionActor(token, ip) : null;
		if (identity?.renewed) setAuthCookie(grii_session, token, sessionLifetimeSeconds);
		return { actor: identity?.actor ?? null, ip };
	}
);

type SessionIdentity = NonNullable<Awaited<ReturnType<typeof sessionActor>>>;

export function requireActor({ actor }: { actor: SessionIdentity['actor'] | null }) {
	if (!actor) throw new UnauthorizedError('error_signed_out');
	return { actor };
}
