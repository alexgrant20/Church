import { z } from 'zod';
import { db } from '$lib/server/db/client';
import { NotFoundError } from '$lib/server/errors';
import { recordAudit } from '$lib/server/modules/audit/service';
import type { AccessibleBranches } from '$lib/server/modules/branch/access';
import { getSetting } from '$lib/server/modules/settings/service';
import { viewAccess } from './access';
import { householdBranchIds } from './record-repository';
import { memberScope } from './scope';
import { arrangeTree, type TreeLink } from './tree-arrange';
import * as repo from './tree-repository';

export const MAX_TREE_PEOPLE = 200;

export type TreeNode = {
	key: string;
	personId: string | null;
	fullName: string | null;
	memberCode: string | null;
	isMember: boolean;
	deceased: boolean;
	root: boolean;
	generation: number;
	column: number;
};

export type FamilyTree = {
	root: { id: string; fullName: string };
	access: 'own' | 'cross';
	nodes: TreeNode[];
	links: TreeLink[];
	truncated: boolean;
};

type Loaded = Awaited<ReturnType<typeof loadTree>>;

async function loadTree(rootId: string) {
	const ids = await repo.connectedFamilyIds(rootId, MAX_TREE_PEOPLE + 1);
	const kept = ids.slice(0, MAX_TREE_PEOPLE);
	const [persons, rows] = await Promise.all([repo.treePeople(kept), repo.treeLinks(kept)]);
	const households = await householdBranchIds([...new Set(persons.map((p) => p.householdId))]);
	const links: TreeLink[] = rows.map((r) => ({
		kind: r.kind,
		from: r.personId,
		to: r.relatedPersonId,
		ended: r.endedOn !== null
	}));
	return { persons, links, households, truncated: ids.length > MAX_TREE_PEOPLE };
}

// A relative the viewer may not see keeps the tree connected but carries nothing about them.
function toNodes(rootId: string, t: Loaded, scope: AccessibleBranches) {
	const placed = arrangeTree(rootId, t.persons, t.links);
	const keyOf = new Map<string, string>();
	let hidden = 0;
	const nodes = t.persons.map((p): TreeNode => {
		const cell = placed.get(p.id)!;
		if (viewAccess(p, scope, t.households) === null) {
			const key = `hidden-${++hidden}`;
			keyOf.set(p.id, key);
			const blank = { personId: null, fullName: null, memberCode: null };
			return { key, ...blank, isMember: true, deceased: false, root: false, ...cell };
		}
		keyOf.set(p.id, p.id);
		const { id, fullName, memberCode, isMember } = p;
		const deceased = p.deceasedOn !== null;
		return {
			key: id,
			personId: id,
			fullName,
			memberCode,
			isMember,
			deceased,
			...cell,
			root: id === rootId
		};
	});
	const links = t.links.map((l) => ({ ...l, from: keyOf.get(l.from)!, to: keyOf.get(l.to)! }));
	return { nodes, links };
}

export async function getFamilyTree(id: string): Promise<FamilyTree> {
	if (!z.uuid().safeParse(id).success) throw new NotFoundError('Person', id);
	// 404 when off, so the URL behaves as if the screen does not exist.
	if (!(await getSetting('membership.family_tree_enabled'))) throw new NotFoundError('Person', id);
	const scope = memberScope();
	const tree = await loadTree(id);
	const root = tree.persons.find((p) => p.id === id);
	const access = root ? viewAccess(root, scope, tree.households) : null;
	// 404, not 403: the URL must not confirm the person exists.
	if (!root || !access) throw new NotFoundError('Person', id);
	if (access === 'cross') {
		await db.transaction((tx) =>
			recordAudit(tx, {
				action: 'person.viewed_cross_branch',
				entityType: 'person',
				entityId: id,
				branchId: root.homeBranchId,
				metadata: { via: 'family_tree' }
			})
		);
	}
	const { nodes, links } = toNodes(id, tree, scope);
	return {
		root: { id, fullName: root.fullName },
		access,
		nodes,
		links,
		truncated: tree.truncated
	};
}
