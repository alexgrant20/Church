import { declineInput, passwordRequestInput, personParams, verifyCodeInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { cookieToken, setAuthCookie } from '../../http/auth-cookie';
import { clientIp } from '../../http/client-ip';
import { requestLocale } from '../../http/request-locale';
import { verifyEmailCode } from '../registration/code/service';
import {
	approveLoginRequest,
	declineLoginRequest,
	listLoginRequests,
	requestLoginCode,
	submitLoginRequest
} from './service';

export const loginRequestRoutes = new Elysia({ prefix: '/login-requests' })
	.use(actorPlugin)
	.post(
		'/code',
		async ({ body, request, server, cookie: { grii_challenge }, status }) => {
			const { challengeToken } = await requestLoginCode(
				body.email,
				clientIp(request, server),
				requestLocale(request)
			);
			setAuthCookie(grii_challenge, challengeToken, 1800);
			return status(202, {});
		},
		{ body: passwordRequestInput }
	)
	.post(
		'/code/verify',
		async ({ body, cookie: { grii_challenge } }) => {
			await verifyEmailCode(cookieToken(grii_challenge), body.code, 'login_request');
			return {};
		},
		{ body: verifyCodeInput }
	)
	.post('/', async ({ body, request, server, cookie: { grii_challenge }, status }) => {
		await submitLoginRequest(
			cookieToken(grii_challenge),
			body,
			clientIp(request, server),
			requestLocale(request)
		);
		setAuthCookie(grii_challenge, '', 0);
		return status(202, {});
	})
	.resolve(requireActor)
	.resolve(requireStaff)
	.get('/', ({ actor, query }) => listLoginRequests(actor, query))
	.post(
		'/:id/approve',
		async ({ actor, params }) => {
			await approveLoginRequest(actor, params.id);
			return {};
		},
		{ params: personParams }
	)
	.post(
		'/:id/decline',
		async ({ actor, params, body }) => {
			await declineLoginRequest(actor, params.id, body);
			return {};
		},
		{ params: personParams, body: declineInput }
	);
