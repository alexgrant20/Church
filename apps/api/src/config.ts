import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);
const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ });
const key32 = z.base64().refine((key) => Buffer.from(key, 'base64').length === 32, {
	message: 'Key must decode to exactly 32 bytes'
});

const settings = z.object({
	DATABASE_URL: postgresUrl,
	TEST_DATABASE_URL: postgresUrl.optional(),
	API_PORT: port.default(3000),
	PAYMENT_PROVIDER: z.enum(['midtrans', 'fake']).default('midtrans'),
	BOOKING_PUBLIC_ORIGIN: z
		.url({ protocol: /^https?$/ })
		.transform((url) => new URL(url).origin)
		.optional(),
	DATABASE_POOL_SIZE: z.coerce.number().int().positive().default(20),
	UPLOAD_DIR: z.string().min(1).default('./uploads'),
	NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
	HMAC_KEY: z.base64().refine((key) => Buffer.from(key, 'base64').length >= 32, {
		message: 'HMAC_KEY must decode to at least 32 bytes'
	}),
	IDENTITY_ENCRYPTION_KEY: key32,
	IDENTITY_HASH_KEY: key32,
	SECRETS_ENCRYPTION_KEY: key32,
	LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().positive().default(5),
	// Shared church Wi-Fi and mobile carrier NAT put many people behind one address.
	IP_CODES_PER_HOUR: z.coerce.number().int().positive().default(60),
	IP_SUBMITS_PER_HOUR: z.coerce.number().int().positive().default(30),
	IP_LOGINS_PER_MINUTE: z.coerce.number().int().positive().default(60),
	// Behind Caddy the client address is the last X-Forwarded-For entry.
	TRUST_PROXY: z.stringbool().optional()
});

const mail = z.discriminatedUnion('MAIL_TRANSPORT', [
	z.object({ MAIL_TRANSPORT: z.literal('log').default('log') }),
	z.object({
		MAIL_TRANSPORT: z.literal('smtp'),
		SMTP_HOST: z.string().trim().min(1),
		SMTP_PORT: port,
		SMTP_USER: z.string().trim().min(1),
		SMTP_PASSWORD: z.string().min(1),
		MAIL_FROM: z.string().trim().min(1)
	})
]);

const configSchema = settings
	.and(mail)
	.refine((env) => env.NODE_ENV !== 'production' || env.MAIL_TRANSPORT === 'smtp', {
		path: ['MAIL_TRANSPORT'],
		message: 'Production requires SMTP'
	})
	.refine(
		(env) => env.NODE_ENV !== 'production' || env.BOOKING_PUBLIC_ORIGIN?.startsWith('https://'),
		{
			path: ['BOOKING_PUBLIC_ORIGIN'],
			message: 'Production requires an HTTPS booking public origin'
		}
	)
	// Production always runs behind Caddy; without this every visitor shares one per-IP limit.
	.transform((env) => ({
		...env,
		TRUST_PROXY: env.TRUST_PROXY ?? env.NODE_ENV === 'production',
		BOOKING_PUBLIC_ORIGIN: env.BOOKING_PUBLIC_ORIGIN ?? 'http://localhost:5173'
	}))
	.readonly();

export function parseConfig(env: Record<string, string | undefined>) {
	return configSchema.parse(env);
}

export const config = parseConfig(Bun.env);
