import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit';
import { logError } from '$lib/server/modules/error-log/service';
import { hasNul } from '$lib/server/nul-guard';
import { sequence } from '@sveltejs/kit/hooks';
import { runWithContext } from '$lib/server/context';
import { validateSessionToken } from '$lib/server/modules/auth/service';
import { config } from '$lib/server/config';
import { readTheme } from '$lib/server/theme';
import { runJobs } from '$lib/server/jobs';
import { paraglideMiddleware } from '$lib/paraglide/server';

const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) => {
		event.request = request;
		return resolve(event, {
			transformPageChunk: ({ html }) => html.replace('%paraglide.lang%', locale)
		});
	});

const handleTheme: Handle = ({ event, resolve }) => {
	const theme = readTheme(event.cookies);
	event.locals.theme = theme;
	return resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%theme%', theme === 'system' ? '' : ` data-theme="${theme}"`)
	});
};

const handleSession: Handle = async ({ event, resolve }) => {
	const token = event.cookies.get(config.SESSION_COOKIE_NAME);
	const { person, actingAsPersonId, roleAssignments } = token
		? await validateSessionToken(token)
		: { person: null, actingAsPersonId: null, roleAssignments: [] };

	event.locals.person = person;
	event.locals.actingAsPersonId = actingAsPersonId;
	event.locals.roleAssignments = roleAssignments;

	return runWithContext(
		{
			personId: person?.id ?? null,
			actingAsPersonId,
			roleAssignments,
			ip: event.getClientAddress()
		},
		() => resolve(event)
	);
};

const handleNul: Handle = ({ event, resolve }) =>
	hasNul(event.url) ? new Response('Bad request', { status: 400 }) : resolve(event);

export const handle: Handle = sequence(handleNul, handleParaglide, handleTheme, handleSession);

export const handleError: HandleServerError = async ({ error, event, status }) => {
	if (status < 500) return;
	console.error(error);
	const where = {
		route: event.route.id,
		method: event.request.method,
		personId: event.locals.person?.id ?? null
	};
	// A failing log write must not replace the original error.
	await logError(error, where).catch((err) => console.error('error log failed', err?.name));
	return { message: 'Internal server error' };
};

export const init: ServerInit = () => {
	if (process.env.NODE_ENV === 'test') return;
	setInterval(
		() => runJobs().catch((err) => console.error('job run failed', err.name)),
		5 * 60_000
	);
};
