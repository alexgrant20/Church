import { expect, test } from 'bun:test';
import { grantRoleInput } from './staff';

test('a pastor grant requires a serving branch', () => {
	const input = { personId: crypto.randomUUID(), email: 'pastor@example.com', role: 'pastor' };
	const missing = grantRoleInput.safeParse({ ...input, branchId: null });
	expect(missing.error?.issues).toEqual([
		expect.objectContaining({ path: ['branchId'], message: 'error_invalid' })
	]);
	expect(grantRoleInput.safeParse({ ...input, branchId: crypto.randomUUID() }).success).toBe(true);
});
