import { redact } from './redact';
import { insertErrorLog } from './repository';

type Where = { route: string | null; method: string; personId: string | null };

export async function logError(err: unknown, where: Where): Promise<void> {
	const message = err instanceof Error ? err.message : String(err);
	const stack = err instanceof Error && err.stack ? redact(err.stack) : null;
	await insertErrorLog({
		message: redact(message),
		stack,
		route: where.route?.slice(0, 255) ?? null,
		method: where.method.slice(0, 10),
		personId: where.personId
	});
}
