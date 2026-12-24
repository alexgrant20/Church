import { loginInput, passwordRequestInput, passwordSetInput, verifyCodeInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor } from '../../http/actor-plugin';
import { cookieToken, setAuthCookie } from '../../http/auth-cookie';
import { clientIp } from '../../http/client-ip';
import { requestLocale } from '../../http/request-locale';
import { newToken } from './identifier';
import { login, verifyLogin } from './login/login-service';
import { requestPassword, setPassword } from './password/password-service';
import { endSession, sessionLifetimeSeconds } from './session/session';

export const authRoutes = new Elysia({ prefix: '/auth' })
	.use(actorPlugin)
	.post(
		'/login',
		async ({ body, request, server, cookie: { grii_challenge } }) => {
			const { challengeToken } = await login(
				body,
				clientIp(request, server),
				requestLocale(request)
			);
			setAuthCookie(grii_challenge, challengeToken, 600);
			return {};
		},
		{ body: loginInput }
	)
	.post(
		'/login/verify',
		async ({ body, cookie: { grii_challenge, grii_session } }) => {
			const { sessionToken } = await verifyLogin(cookieToken(grii_challenge), body.code);
			setAuthCookie(grii_session, sessionToken, sessionLifetimeSeconds);
			setAuthCookie(grii_challenge, '', 0);
			return {};
		},
		{ body: verifyCodeInput }
	)
	.post(
		'/password',
		async ({ body, request, server, cookie: { grii_challenge }, status }) => {
			const { challengeToken } = await requestPassword(
				body.email,
				clientIp(request, server),
				requestLocale(request)
			);
			setAuthCookie(grii_challenge, challengeToken ?? newToken(), 600);
			return status(202, {});
		},
		{ body: passwordRequestInput }
	)
	.post(
		'/password/verify',
		async ({ body, cookie: { grii_challenge } }) => {
			await setPassword(cookieToken(grii_challenge), body.code, body.password);
			setAuthCookie(grii_challenge, '', 0);
			return {};
		},
		{ body: passwordSetInput }
	)
	.resolve(requireActor)
	.get(
		'/me',
		({ actor: { personId, fullName, roles, homeBranchCode, homeBranchName, locale } }) => ({
			personId,
			fullName,
			roles,
			homeBranchCode,
			homeBranchName,
			locale
		})
	)
	.post('/logout', async ({ cookie: { grii_session } }) => {
		await endSession(cookieToken(grii_session));
		setAuthCookie(grii_session, '', 0);
		return {};
	});
