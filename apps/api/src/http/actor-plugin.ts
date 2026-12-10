import { Elysia } from 'elysia';
import { ForbiddenError, UnauthorizedError } from '../errors';
import { sessionActor, sessionLifetimeSeconds } from '../modules/auth/session/session';
import { getCheckInBranchIds } from '../modules/scope/scope';
import { cookieToken, setAuthCookie } from './auth-cookie';

export const actorPlugin = new Elysia({ name: 'actor' }).derive(
	{ as: 'scoped' },
	async ({ cookie: { grii_session } }) => {
		const token = cookieToken(grii_session);
		const identity = token ? await sessionActor(token) : null;
		if (identity?.renewed) setAuthCookie(grii_session, token, sessionLifetimeSeconds);
		return { actor: identity?.actor ?? null };
	}
);

type SessionIdentity = NonNullable<Awaited<ReturnType<typeof sessionActor>>>;

export function requireActor({ actor }: { actor: SessionIdentity['actor'] | null }) {
	if (!actor) throw new UnauthorizedError('error_signed_out');
	return { actor };
}

// Members sign in too; staff routes resolve this after requireActor.
export function requireStaff({ actor }: { actor: SessionIdentity['actor'] }) {
	if (!actor.roles.some(({ role }) => role !== 'usher')) throw new ForbiddenError();
	return { actor };
}

export function requireUsher({ actor }: { actor: SessionIdentity['actor'] }) {
	if (!getCheckInBranchIds(actor).length) throw new ForbiddenError();
	return { actor };
}
