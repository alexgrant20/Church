import { loginInput, verifyCodeInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor } from '../../http/actor-plugin';
import { cookieToken, setAuthCookie } from '../../http/auth-cookie';
import { login, verifyLogin } from './login-service';
import { endSession, sessionLifetimeSeconds } from './session';

export const authRoutes = new Elysia({ prefix: '/auth' })
	.use(actorPlugin)
	.post(
		'/login',
		async ({ body, ip, cookie: { grii_challenge } }) => {
			const { challengeToken } = await login(body, ip);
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
	.resolve(requireActor)
	.get('/me', ({ actor: { personId, fullName, roles } }) => ({ personId, fullName, roles }))
	.post('/logout', async ({ cookie: { grii_session } }) => {
		await endSession(cookieToken(grii_session));
		setAuthCookie(grii_session, '', 0);
		return {};
	});
