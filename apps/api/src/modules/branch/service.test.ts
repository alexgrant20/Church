import { expect, test } from 'bun:test';
import { ZodError } from 'zod';
import { ForbiddenError } from '../../errors';
import type { Actor } from '../scope/actor';
import { createBranch, getBranch, listBranches, updateBranch } from './service';

const id = crypto.randomUUID();
const staff: Actor = {
	personId: crypto.randomUUID(),
	roles: [{ role: 'branch_admin', branchId: id }],
	ip: ''
};
const superadmin: Actor = { ...staff, roles: [{ role: 'superadmin', branchId: null }] };
const fields = {
	name: 'Central',
	city: 'Jakarta',
	addressLine: 'Main Street',
	timezone: 'Asia/Jakarta'
};

test('a single branch read validates its id', async () => {
	await expect(getBranch(superadmin, 'invalid')).rejects.toBeInstanceOf(ZodError);
});

test('branch writes require a superadmin even on their own branch', async () => {
	await expect(createBranch(staff, { ...fields, code: 'JKT' })).rejects.toBeInstanceOf(
		ForbiddenError
	);
	await expect(
		updateBranch(staff, id, { ...fields, updatedAt: new Date().toISOString() })
	).rejects.toBeInstanceOf(ForbiddenError);
});

test('branch creation validates the code, timezone and column lengths', async () => {
	for (const invalid of [
		{ code: 'jkt' },
		{ code: 'A' },
		{ code: 'ABCDEFGHI' },
		{ name: '   ' },
		{ name: 'a'.repeat(256) },
		{ city: 'a'.repeat(151) },
		{ addressLine: 'a'.repeat(501) },
		{ timezone: 'Unknown/Zone' }
	]) {
		await expect(
			createBranch(superadmin, { ...fields, code: 'JKT', ...invalid })
		).rejects.toBeInstanceOf(ZodError);
	}
});

test('branch edits require the loaded timestamp', async () => {
	await expect(updateBranch(superadmin, id, fields)).rejects.toBeInstanceOf(ZodError);
	await expect(
		updateBranch(superadmin, id, { ...fields, updatedAt: 'yesterday' })
	).rejects.toBeInstanceOf(ZodError);
});

test('branch edits reject versions that would lose precision in a Date', async () => {
	const updatedAt = '2026-12-06T12:00:00.123001Z';
	await expect(updateBranch(superadmin, id, { ...fields, updatedAt })).rejects.toBeInstanceOf(
		ZodError
	);
});

test('branch lists reject malformed cursors and page sizes', async () => {
	for (const query of [{ cursor: 'bad-id' }, { limit: 'bad' }, { limit: '0' }]) {
		await expect(listBranches(staff, query)).rejects.toBeInstanceOf(ZodError);
	}
});
