import { passwordRequestInput, registrationInput, verifyCodeInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { NotFoundError } from '../../errors';
import { cookieToken, setAuthCookie } from '../../http/auth-cookie';
import { clientIp } from '../../http/client-ip';
import { requestLocale } from '../../http/request-locale';
import { isEmailFree } from '../account/service';
import { requestEmailCode, verifyEmailCode } from './code/service';
import { resolveLink } from './link/service';
import { submitRegistration } from './submit/service';

async function liveLink(token: string) {
	const link = await resolveLink(token);
	if (!link) throw new NotFoundError();
	return link;
}

export const registerRoutes = new Elysia({ prefix: '/register' })
	.get('/:token', async ({ params }) => ({ branchName: (await liveLink(params.token)).branchName }))
	.post(
		'/:token/code',
		async ({ params, body, request, server, cookie: { grii_challenge }, status }) => {
			await liveLink(params.token);
			const ip = clientIp(request, server);
			const { challengeToken } = await requestEmailCode(
				'registration',
				body.email,
				ip,
				isEmailFree,
				{ locale: requestLocale(request) }
			);
			setAuthCookie(grii_challenge, challengeToken, 1800);
			return status(202, {});
		},
		{ body: passwordRequestInput }
	)
	.post(
		'/:token/code/verify',
		async ({ body, cookie: { grii_challenge } }) => {
			await verifyEmailCode(cookieToken(grii_challenge), body.code, 'registration');
			return {};
		},
		{ body: verifyCodeInput }
	)
	.post(
		'/:token',
		async ({ params, body, request, server, cookie: { grii_challenge }, status }) => {
			const ip = clientIp(request, server);
			await submitRegistration(
				params.token,
				cookieToken(grii_challenge),
				body,
				ip,
				requestLocale(request)
			);
			setAuthCookie(grii_challenge, '', 0);
			return status(201, {});
		},
		{ body: registrationInput }
	);
