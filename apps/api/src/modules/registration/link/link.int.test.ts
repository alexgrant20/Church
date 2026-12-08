import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { auditLogs } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { NotFoundError } from '../../../errors';
import { otherBranch, signIn } from '../../person/test-fixtures';
import { getLink, resolveLink, rotateLink } from './service';

beforeEach(resetDb);

test('the first read creates the link and later reads return it', async () => {
	const { actor, branchId } = await signIn();
	const first = await getLink(actor, branchId);
	expect(first.token).toMatch(/^[\w-]{43}$/);
	expect((await getLink(actor, branchId)).token).toBe(first.token);
	expect(await resolveLink(first.token)).toMatchObject({ branchId, branchName: 'Central' });
});

test('rotating replaces the link and the old one stops at once', async () => {
	const { actor, branchId } = await signIn();
	const old = await getLink(actor, branchId);
	const rotated = await rotateLink(actor, branchId);
	expect(rotated.token).not.toBe(old.token);
	expect(await resolveLink(old.token)).toBeNull();
	expect((await getLink(actor, branchId)).token).toBe(rotated.token);
});

test('another branch’s link is not found', async () => {
	const { actor } = await signIn();
	const east = await otherBranch();
	await expect(getLink(actor, east)).rejects.toBeInstanceOf(NotFoundError);
	await expect(rotateLink(actor, east)).rejects.toBeInstanceOf(NotFoundError);
});

test('audit rows never hold the token', async () => {
	const { actor, branchId } = await signIn();
	const { token } = await getLink(actor, branchId);
	const rotated = await rotateLink(actor, branchId);
	const logs = await db.select().from(auditLogs);
	expect(logs.map((row) => row.action).sort()).toEqual([
		'registration_link.created',
		'registration_link.rotated'
	]);
	expect(JSON.stringify(logs)).not.toContain(token);
	expect(JSON.stringify(logs)).not.toContain(rotated.token);
});

test('two first reads at once create one link', async () => {
	const { actor, branchId } = await signIn();
	const [a, b] = await Promise.all([getLink(actor, branchId), getLink(actor, branchId)]);
	expect(a.token).toBe(b.token);
});
