import { expect, test } from 'bun:test';
import { clientIp, visitorNetwork } from './client-ip';

test.each([
	['203.0.113.7', '203.0.113.7'],
	['::ffff:203.0.113.7', '203.0.113.7'],
	['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
	['2001:DB8:1:2::ffff', '2001:db8:1:2::/64'],
	['2001:0db8:0001:0002::1', '2001:db8:1:2::/64'],
	['2001:db8::1', '2001:db8:0:0::/64'],
	['::1', '0:0:0:0::/64'],
	['unknown', 'unknown']
])('%s is limited as %s', (ip, network) => {
	expect(visitorNetwork(ip)).toBe(network);
});

test('behind the proxy only the address the proxy added counts, elsewhere none does', () => {
	const request = new Request('http://localhost', {
		headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.7' }
	});
	expect(clientIp(request, null, true)).toBe('203.0.113.7');
	expect(clientIp(request, null, false)).toBe('unknown');
});
