import type { roleAssignments } from '../../db/schema/role';

export type Actor = {
	personId: string;
	roles: Pick<typeof roleAssignments.$inferSelect, 'role' | 'branchId'>[];
	ip: string;
};
