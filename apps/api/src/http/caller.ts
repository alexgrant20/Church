import type { Locale } from '@grii/shared';
import type { Server } from 'bun';
import { clientIp } from './client-ip';
import { requestLocale } from './request-locale';

export type Caller = { ip: string; locale: Locale };

export function callerOf(request: Request, server: Server<unknown> | null): Caller {
	return { ip: clientIp(request, server), locale: requestLocale(request) };
}
