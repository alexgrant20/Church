export type RoleName = { role: string };

export const hasAdminRole = (roles: RoleName[]) =>
	roles.some(({ role }) => role === 'superadmin' || role === 'branch_admin');

export function canManageBranch(
	roles: (RoleName & { branchId: string | null })[],
	branchId: string
) {
	return roles.some(
		(role) =>
			role.role === 'superadmin' || (role.role === 'branch_admin' && role.branchId === branchId)
	);
}

export function landingPath(roles: RoleName[]) {
	if (hasAdminRole(roles)) return '/people';
	return roles.some(({ role }) => role === 'pastor') ? '/my-services' : '/';
}
