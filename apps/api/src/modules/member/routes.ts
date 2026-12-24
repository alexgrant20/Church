import { passwordRequestInput, personParams, verifyCodeInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor } from '../../http/actor-plugin';
import { cookieToken, setAuthCookie } from '../../http/auth-cookie';
import { clientIp } from '../../http/client-ip';
import { requestLocale } from '../../http/request-locale';
import { setMyLocale } from '../account/service';
import { requestAddition } from './addition-service';
import { updateMyPerson } from './edit-service';
import { confirmEmailChange, requestEmailChange } from './email-service';
import { getMyHousehold, getMyPerson } from './household-service';

// Every signed-in person, staff included, sees only their own household here.
export const memberRoutes = new Elysia({ prefix: '/me' })
	.use(actorPlugin)
	.resolve(requireActor)
	.put('/locale', ({ actor, body }) => setMyLocale(actor, body))
	.get('/household', ({ actor, query }) => getMyHousehold(actor, query))
	.get('/people/:id', ({ actor, params }) => getMyPerson(actor, params.id), {
		params: personParams
	})
	.patch(
		'/people/:id',
		({ actor, params, body, request, server }) =>
			updateMyPerson(actor, params.id, body, clientIp(request, server)),
		{ params: personParams }
	)
	.post(
		'/people/:id/email/code',
		async ({ actor, params, body, request, server, cookie: { grii_challenge }, status }) => {
			const ip = clientIp(request, server);
			const { challengeToken } = await requestEmailChange(
				actor,
				params.id,
				body.email,
				ip,
				requestLocale(request)
			);
			setAuthCookie(grii_challenge, challengeToken, 600);
			return status(202, {});
		},
		{ params: personParams, body: passwordRequestInput }
	)
	.post(
		'/people/:id/email',
		async ({ actor, params, body, cookie: { grii_challenge } }) => {
			await confirmEmailChange(actor, params.id, cookieToken(grii_challenge), body.code);
			setAuthCookie(grii_challenge, '', 0);
			return {};
		},
		{ params: personParams, body: verifyCodeInput }
	)
	.post('/additions', async ({ actor, body, request, server, status }) => {
		await requestAddition(actor, body, clientIp(request, server));
		return status(201, {});
	});
