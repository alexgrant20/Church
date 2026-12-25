import { isIPv6 } from 'node:net';
import type { Server } from 'bun';
import { config } from '../config';

// One IPv6 subscriber owns a whole /64, so per-visitor limits count the network, not the address.
export function visitorNetwork(ip: string) {
	const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
	if (mapped) return mapped[1];
	if (!isIPv6(ip)) return ip;
	const [head, tail] = ip.split('::');
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const zeros = Array<string>(8 - left.length - right.length).fill('0');
	const network = [...left, ...zeros, ...right].slice(0, 4);
	return network.map((group) => parseInt(group, 16).toString(16)).join(':') + '::/64';
}

export function clientIp(
	request: Request,
	server: Server<unknown> | null,
	trustProxy = config.TRUST_PROXY
) {
	if (trustProxy) {
		// Only the last address was added by our own proxy; a caller can send the others.
		const forwarded = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
		if (forwarded) return visitorNetwork(forwarded);
	}
	return visitorNetwork(server?.requestIP(request)?.address ?? 'unknown');
}
