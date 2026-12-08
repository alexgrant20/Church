import { createHash, createHmac, randomBytes } from 'node:crypto';
import { normalizeEmail } from '@grii/shared';
import { config } from '../../config';

export { normalizeEmail };
const key = Buffer.from(config.HMAC_KEY, 'base64');

export function identifierHash(email: string) {
	return createHmac('sha256', key)
		.update('email:' + normalizeEmail(email))
		.digest('hex');
}

export function codeHash(challengeToken: string, code: string) {
	return createHmac('sha256', key)
		.update('otp:' + challengeToken + ':' + code)
		.digest('hex');
}

export function newToken() {
	return randomBytes(32).toString('base64url');
}

export function tokenHash(token: string) {
	return createHash('sha256').update(token).digest('hex');
}

export function ipHash(ip: string) {
	return createHmac('sha256', key)
		.update('ip:' + ip)
		.digest('hex');
}
