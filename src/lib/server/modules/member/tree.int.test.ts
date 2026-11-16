import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db } from '$lib/server/db/client';
import { auditLogs, people, personRelationships, systemSettings } from '$lib/server/db/schema';
import { resetDb } from '$lib/server/db/test/reset';
import { makeBranch, makeHousehold, makePerson } from '$lib/server/db/test/factories';
import { ForbiddenError, NotFoundError } from '$lib/server/errors';
import { asStaff } from '$lib/server/modules/registration/test-support';
import * as recordRepo from './record-repository';
import { getMember } from './record-service';
import * as treeRepo from './tree-repository';
import { getFamilyTree, MAX_TREE_PEOPLE } from './tree-service';

const spouse = (a: string, b: string) => {
	const [personId, relatedPersonId] = [a, b].sort();
	return { kind: 'spouse' as const, personId, relatedPersonId };
};
const parent = (personId: string, relatedPersonId: string) => ({
	kind: 'parent' as const,
	personId,
	relatedPersonId
});

async function family() {
	const [A, B] = [await makeBranch(), await makeBranch()];
	const [h1, h2, h3, h4] = [
		await makeHousehold(),
		await makeHousehold(),
		await makeHousehold(),
		await makeHousehold()
	];
	const inA = (fullName: string, householdId: string, extra = {}) =>
		makePerson({ homeBranchId: A.id, householdId, fullName, ...extra });
	const budi = await inA('Budi', h1.id);
	const sari = await inA('Sari', h1.id);
	const andi = await inA('Andi', h2.id);
	const rina = await makePerson({ homeBranchId: B.id, householdId: h2.id, fullName: 'Rina' });
	const wati = await makePerson({
		homeBranchId: B.id,
		householdId: h3.id,
		fullName: 'Wati',
		birthDate: '1941-07-13',
		memberCode: 'WATI-CODE'
	});
	const kakek = await inA('Kakek', (await makeHousehold()).id, { deceasedOn: '2020-02-02' });
	const tono = await inA('Tono', h4.id);
	const lina = await inA('Lina', h4.id, { isMember: false, memberCode: null });
	await db
		.insert(personRelationships)
		.values([
			spouse(budi.id, sari.id),
			parent(budi.id, andi.id),
			parent(sari.id, andi.id),
			spouse(andi.id, rina.id),
			parent(wati.id, rina.id),
			parent(kakek.id, budi.id),
			parent(kakek.id, tono.id),
			spouse(tono.id, lina.id)
		]);
	return { A, B, budi, sari, andi, rina, wati, kakek, tono, lina };
}

// One insert per table, so a large family costs two queries to build, not one per person.
async function chain(rootId: string, branchId: string, length: number) {
	const [{ cityId, householdId }] = await db
		.select({ cityId: people.cityId, householdId: people.householdId })
		.from(people)
		.where(eq(people.id, rootId));
	const rows = await db.execute<{ id: string; n: number }>(sql`
		insert into people (full_name, sex, birth_date, address_line, home_branch_id, household_id,
			city_id, is_member)
		select 'Chain ' || n, 'male', '2000-01-01', 'Jl. Test', ${branchId}, ${householdId},
			${cityId}, false
		from generate_series(1, ${length}) n
		returning id, substring(full_name from 7)::int as n`);
	const ids = [rootId, ...[...rows].sort((a, b) => a.n - b.n).map((r) => r.id)];
	await db.insert(personRelationships).values(ids.slice(1).map((id, i) => parent(ids[i], id)));
	return ids;
}

type Plan = {
	Plan: Plan;
	'Relation Name'?: string;
	'Actual Rows': number;
	'Actual Loops': number;
	Plans?: Plan[];
};

function rowsRead(plan: Plan, table: string): number {
	const own = plan['Relation Name'] === table ? plan['Actual Rows'] * plan['Actual Loops'] : 0;
	return own + (plan.Plans ?? []).reduce((sum, p) => sum + rowsRead(p, table), 0);
}

const asAdminOf = <T>(branchId: string, fn: () => T) => asStaff('branch_admin', branchId, fn);
const viewAudits = () =>
	db.select().from(auditLogs).where(eq(auditLogs.action, 'person.viewed_cross_branch'));
const names = (tree: Awaited<ReturnType<typeof getFamilyTree>>) =>
	tree.nodes.map((n) => n.fullName);

describe('family tree', () => {
	beforeEach(resetDb);

	it('walks the whole connected family', async () => {
		const f = await family();
		const tree = await asAdminOf(f.A.id, () => getFamilyTree(f.budi.id));
		expect(names(tree).sort()).toEqual(
			['Andi', 'Budi', 'Kakek', 'Lina', 'Rina', 'Sari', 'Tono', null].sort()
		);
		expect(tree.truncated).toBe(false);
	});

	it('marks the root', async () => {
		const f = await family();
		const tree = await asAdminOf(f.A.id, () => getFamilyTree(f.budi.id));
		const roots = tree.nodes.filter((n) => n.root);
		expect(roots.map((n) => n.personId)).toEqual([f.budi.id]);
		expect(tree.root).toEqual({ id: f.budi.id, fullName: 'Budi' });
	});

	it('hides a relative the viewer may not see', async () => {
		const f = await family();
		const tree = await asAdminOf(f.A.id, () => getFamilyTree(f.budi.id));
		const hidden = tree.nodes.filter((n) => n.personId === null);
		expect(hidden).toHaveLength(1);
		expect(hidden[0]).toMatchObject({ fullName: null, memberCode: null });
		const json = JSON.stringify(tree);
		for (const leak of [f.wati.id, 'Wati', '1941-07-13', 'WATI-CODE']) {
			expect(json).not.toContain(leak);
		}
		const keys = new Set(tree.nodes.map((n) => n.key));
		expect(tree.links.every((l) => keys.has(l.from) && keys.has(l.to))).toBe(true);
	});

	it('keeps the deceased and non-members, labelled', async () => {
		const f = await family();
		const tree = await asAdminOf(f.A.id, () => getFamilyTree(f.budi.id));
		const node = (id: string) => tree.nodes.find((n) => n.personId === id)!;
		expect(node(f.kakek.id).deceased).toBe(true);
		expect(node(f.lina.id).isMember).toBe(false);
	});

	it('draws an ended marriage', async () => {
		const f = await family();
		await db
			.update(personRelationships)
			.set({ endedOn: '2015-01-01' })
			.where(eq(personRelationships.kind, 'spouse'));
		const tree = await asAdminOf(f.A.id, () => getFamilyTree(f.budi.id));
		const link = tree.links.find((l) => l.kind === 'spouse' && [l.from, l.to].includes(f.sari.id));
		expect(link?.ended).toBe(true);
		expect(names(tree)).toContain('Sari');
	});

	it('skips soft-deleted people and relationships', async () => {
		const f = await family();
		await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, f.tono.id));
		const tree = await asAdminOf(f.A.id, () => getFamilyTree(f.budi.id));
		expect(names(tree)).not.toContain('Tono');
		expect(names(tree)).not.toContain('Lina');
	});

	it('stops at 200 people', async () => {
		const f = await family();
		await chain(f.kakek.id, f.A.id, 205);
		const tree = await asAdminOf(f.A.id, () => getFamilyTree(f.kakek.id));
		expect(tree.nodes).toHaveLength(MAX_TREE_PEOPLE);
		expect(tree.nodes.some((n) => n.root)).toBe(true);
		expect(tree.truncated).toBe(true);
		const keys = new Set(tree.nodes.map((n) => n.key));
		expect(tree.links.every((l) => keys.has(l.from) && keys.has(l.to))).toBe(true);
	});

	it('keeps the closest relatives', async () => {
		const root = await makePerson();
		const same = { homeBranchId: root.homeBranchId, householdId: root.householdId };
		const kids = [await makePerson(same), await makePerson(same), await makePerson(same)];
		await db.insert(personRelationships).values(kids.map((k) => parent(root.id, k.id)));
		const line = await chain(kids[0].id, root.homeBranchId, 250);
		const tree = await asAdminOf(root.homeBranchId, () => getFamilyTree(root.id));
		const ids = new Set(tree.nodes.map((n) => n.personId));
		for (const p of [root, ...kids]) expect(ids.has(p.id)).toBe(true);
		for (const id of line.slice(-50)) expect(ids.has(id)).toBe(false);
	});

	it('reads only what it shows', async () => {
		const root = await makePerson();
		await chain(root.id, root.homeBranchId, 5000);
		const ids = await treeRepo.connectedFamilyIds(root.id, MAX_TREE_PEOPLE + 1);
		expect(ids).toHaveLength(MAX_TREE_PEOPLE + 1);
		expect(ids[0]).toBe(root.id);
		// A live database has planner stats; without them Postgres reads the whole table once.
		await db.execute(sql`analyze people, person_relationships`);
		const [row] = await db.execute<{ 'QUERY PLAN': Plan[] }>(
			sql`explain (analyze, format json) ${treeRepo.familyIdsQuery(root.id, MAX_TREE_PEOPLE + 1)}`
		);
		expect(rowsRead(row['QUERY PLAN'][0].Plan, 'person_relationships')).toBeLessThan(2000);
	});

	it('cancels a tree query that runs too long', async () => {
		const slow = db.transaction(async (tx) => {
			await tx.execute(treeRepo.planGuards);
			await tx.execute(sql`select pg_sleep(3)`);
		});
		// 57014 is query_canceled: Postgres stopped it at the timeout.
		await expect(slow).rejects.toMatchObject({ cause: { code: '57014' } });
	});

	it('lists each person once across a cycle of two marriages', async () => {
		const branch = await makeBranch();
		const [a, b, c, d] = [
			await makePerson({ homeBranchId: branch.id }),
			await makePerson({ homeBranchId: branch.id }),
			await makePerson({ homeBranchId: branch.id }),
			await makePerson({ homeBranchId: branch.id })
		];
		await db
			.insert(personRelationships)
			.values([spouse(a.id, b.id), parent(a.id, c.id), parent(b.id, d.id), spouse(c.id, d.id)]);
		const ids = await treeRepo.connectedFamilyIds(a.id, MAX_TREE_PEOPLE + 1);
		expect(ids.sort()).toEqual([a.id, b.id, c.id, d.id].sort());
		const tree = await asAdminOf(branch.id, () => getFamilyTree(a.id));
		expect(new Set(tree.nodes.map((n) => n.key)).size).toBe(4);
	});

	it('uses a fixed number of queries', async () => {
		const f = await family();
		await chain(f.kakek.id, f.A.id, 205);
		const spies = [
			vi.spyOn(treeRepo, 'connectedFamilyIds'),
			vi.spyOn(treeRepo, 'treePeople'),
			vi.spyOn(treeRepo, 'treeLinks'),
			vi.spyOn(recordRepo, 'householdBranchIds')
		];
		await asAdminOf(f.A.id, () => getFamilyTree(f.kakek.id));
		expect(spies.map((s) => s.mock.calls.length)).toEqual([1, 1, 1, 1]);
	});

	it('audits a cross-branch open', async () => {
		const f = await family();
		const own = await asAdminOf(f.B.id, () => getFamilyTree(f.rina.id));
		expect(own.access).toBe('own');
		expect(await viewAudits()).toHaveLength(0);

		const cross = await asAdminOf(f.B.id, () => getFamilyTree(f.andi.id));
		expect(cross.access).toBe('cross');
		const [audit] = await viewAudits();
		expect(audit).toMatchObject({
			entityType: 'person',
			entityId: f.andi.id,
			branchId: f.A.id,
			metadata: expect.objectContaining({ via: 'family_tree' })
		});

		await expect(asAdminOf(f.B.id, () => getFamilyTree(f.budi.id))).rejects.toBeInstanceOf(
			NotFoundError
		);
	});

	it('answers 404 outside scope, for a bad id, and when switched off', async () => {
		const f = await family();
		const C = await makeBranch();
		await expect(asAdminOf(C.id, () => getFamilyTree(f.budi.id))).rejects.toBeInstanceOf(
			NotFoundError
		);
		await expect(asAdminOf(f.A.id, () => getFamilyTree('not-a-uuid'))).rejects.toBeInstanceOf(
			NotFoundError
		);
		await db.insert(systemSettings).values({ key: 'membership.family_tree_enabled', value: false });
		await expect(asAdminOf(f.A.id, () => getFamilyTree(f.budi.id))).rejects.toBeInstanceOf(
			NotFoundError
		);
	});

	it('refuses a group admin', async () => {
		const f = await family();
		await expect(
			asStaff('group_admin', null, () => getFamilyTree(f.budi.id))
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it('getMember reports whether the tree is on', async () => {
		const f = await family();
		expect((await asAdminOf(f.A.id, () => getMember(f.budi.id))).treeEnabled).toBe(true);
		await db.insert(systemSettings).values({ key: 'membership.family_tree_enabled', value: false });
		expect((await asAdminOf(f.A.id, () => getMember(f.budi.id))).treeEnabled).toBe(false);
	});
});
