import { expect, test } from 'bun:test';
import { NotFoundError } from '../../errors';
import type { Actor } from './actor';
import { assertBranchInScope, getAccessibleBranchIds, isBranchAdminOrSuper } from './scope';

function actor(...roles: Actor['roles']): Actor {
	return { personId: 'staff', roles, ip: '127.0.0.1' };
}

test('a superadmin can access every branch even with another role', () => {
	const staff = actor(
		{ role: 'branch_admin', branchId: 'A' },
		{ role: 'superadmin', branchId: null }
	);
	expect(getAccessibleBranchIds(staff)).toBe('all');
	expect(() => assertBranchInScope(staff, 'B')).not.toThrow();
	expect(isBranchAdminOrSuper(staff)).toBe(true);
});

test('a branch admin can access only their assigned branches', () => {
	const staff = actor(
		{ role: 'branch_admin', branchId: 'A' },
		{ role: 'branch_admin', branchId: 'B' }
	);
	expect(getAccessibleBranchIds(staff)).toEqual(['A', 'B']);
	expect(() => assertBranchInScope(staff, 'B')).not.toThrow();
	expect(() => assertBranchInScope(staff, 'C')).toThrow(NotFoundError);
	expect(isBranchAdminOrSuper(staff)).toBe(true);
});

test('a person without roles has no branch access', () => {
	const staff = actor();
	expect(getAccessibleBranchIds(staff)).toEqual([]);
	expect(() => assertBranchInScope(staff, 'A')).toThrow(NotFoundError);
	expect(isBranchAdminOrSuper(staff)).toBe(false);
});
