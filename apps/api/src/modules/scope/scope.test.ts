import { expect, test } from 'bun:test';
import { NotFoundError } from '../../errors';
import type { Actor } from './actor';
import {
	assertBranchInScope,
	assertBranchReadable,
	assertCheckInBranch,
	getAccessibleBranchIds,
	getCheckInBranchIds,
	getReadableBranchIds,
	isBranchAdminOrSuper
} from './scope';

test('usher branches extend check-in scope only', () => {
	const usher = { role: 'usher', branchId: 'A' } as const;
	expect(getCheckInBranchIds(actor(usher))).toEqual(['A']);
	expect(getAccessibleBranchIds(actor(usher))).toEqual([]);
	expect(() => assertCheckInBranch(actor(usher), ['B', 'A'])).not.toThrow();
	expect(() => assertCheckInBranch(actor(usher), ['B', 'C'])).toThrow(NotFoundError);
	expect(getCheckInBranchIds(actor(usher, { role: 'branch_admin', branchId: 'B' }))).toEqual([
		'A',
		'B'
	]);
});

function actor(...roles: Actor['roles']): Actor {
	return { personId: 'staff', roles };
}

test('a superadmin can access every branch even with another role', () => {
	const staff = actor(
		{ role: 'branch_admin', branchId: 'A' },
		{ role: 'superadmin', branchId: null }
	);
	expect(getAccessibleBranchIds(staff)).toBe('all');
	expect(getReadableBranchIds(staff)).toBe('all');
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

test('a pastor can read only their serving branch and has no write scope', () => {
	const staff = actor({ role: 'pastor', branchId: 'A' });
	expect(getReadableBranchIds(staff)).toEqual(['A']);
	expect(getAccessibleBranchIds(staff)).toEqual([]);
	expect(() => assertBranchReadable(staff, 'A')).not.toThrow();
	expect(() => assertBranchReadable(staff, 'B')).toThrow(NotFoundError);
});

test('combined staff roles read each branch once and write only admin branches', () => {
	const pastor = { role: 'pastor', branchId: 'A' } as const;
	const admin = { role: 'branch_admin', branchId: 'B' } as const;
	const staff = actor(pastor, admin);
	expect(getReadableBranchIds(staff)).toEqual(['A', 'B']);
	expect(getAccessibleBranchIds(staff)).toEqual(['B']);
	expect(getReadableBranchIds(actor(pastor, { ...admin, branchId: 'A' }))).toEqual(['A']);
});
