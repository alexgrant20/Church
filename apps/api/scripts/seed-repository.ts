import { branchInput, grantRoleInput, householdInput, type GrantRoleInput } from '@grii/shared';
import type { z } from 'zod';
import type { Tx } from '../src/db/client';
import { accounts, households, people, roleAssignments } from '../src/db/schema';
import { createdDiff } from '../src/modules/audit/diff';
import { recordAudit } from '../src/modules/audit/record';
import { insertBranch } from '../src/modules/branch/repository';
import { sealPersonFields } from '../src/modules/person/identity';

type Branch = z.input<typeof branchInput>;
type Family = z.input<typeof householdInput>['people'];

function seedAudit(
	action: string,
	entityType: string,
	entityId: string,
	branchId: string | null,
	fields: Record<string, unknown> = {}
) {
	return { action, entityType, entityId, branchId, actorPersonId: null, diff: createdDiff(fields) };
}

export async function insertBranchFamilies(tx: Tx, input: Branch, families: Family[]) {
	const fields = branchInput.parse(input);
	const branch = await insertBranch(tx, fields);
	if (!branch)
		throw new Error(`Branch ${fields.code} already exists. Seed a fresh development database.`);
	const branchId = branch.id;
	const homes = await tx
		.insert(households)
		.values(families.map(() => ({})))
		.returning({ id: households.id });
	const members = families.flatMap((family, i) =>
		householdInput.parse({ branchId, people: family }).people.map((person) => ({
			...sealPersonFields(person),
			homeBranchId: branchId,
			householdId: homes[i].id
		}))
	);
	const residents = await tx.insert(people).values(members).returning();
	await recordAudit(tx, [
		seedAudit('branch.created', 'branch', branchId, branchId, fields),
		...homes.map(({ id }) => seedAudit('household.created', 'household', id, branchId)),
		...residents.map(({ id, ...person }) =>
			seedAudit('person.created', 'person', id, branchId, person)
		)
	]);
	return residents;
}

export async function insertSeedStaff(
	tx: Tx,
	staff: (GrantRoleInput & { passwordHash: string })[]
) {
	const grants = staff.map((member) => grantRoleInput.parse(member));
	const passwordSetAt = new Date();
	await tx.insert(accounts).values(
		grants.map(({ personId }, i) => ({
			personId,
			passwordHash: staff[i].passwordHash,
			passwordSetAt
		}))
	);
	const roles = await tx
		.insert(roleAssignments)
		.values(grants.map(({ personId, role, branchId }) => ({ personId, role, branchId })))
		.returning();
	await recordAudit(tx, [
		...roles.map(({ id, personId, role, branchId }) =>
			seedAudit('staff.role_granted', 'role_assignment', id, branchId, { personId, role, branchId })
		),
		...grants.flatMap(({ personId, branchId }) => [
			seedAudit('account.created', 'account', personId, branchId, { status: 'active' }),
			seedAudit('account.password_set', 'account', personId, null)
		])
	]);
}
