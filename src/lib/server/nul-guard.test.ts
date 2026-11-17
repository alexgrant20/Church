import { describe, expect, it } from 'vitest';
import { hasNul } from './nul-guard';

describe('hasNul', () => {
	it('finds a NUL byte in the query or path', () => {
		expect(hasNul(new URL('http://x/api/branches?q=%00'))).toBe(true);
		expect(hasNul(new URL('http://x/members/a%00b'))).toBe(true);
	});

	it('passes ordinary URLs, including other escapes', () => {
		expect(hasNul(new URL('http://x/api/cities?q=Jakarta%20Pusat&cursor=abc'))).toBe(false);
		expect(hasNul(new URL('http://x/members?q=%25_%5C'))).toBe(false);
	});
});
