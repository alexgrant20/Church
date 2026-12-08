import type { Server } from 'bun';
import { config } from '../config';

export function clientIp(request: Request, server: Server<unknown> | null) {
	if (config.TRUST_PROXY) {
		const forwarded = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
		if (forwarded) return forwarded;
	}
	return server?.requestIP(request)?.address ?? 'unknown';
}
