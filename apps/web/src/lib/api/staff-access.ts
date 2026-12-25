export type RoleName = { role: string };

export const hasAdminRole = (roles: RoleName[]) =>
	roles.some(({ role }) => role === 'superadmin' || role === 'branch_admin');

export const hasUsherRole = (roles: RoleName[]) => roles.some(({ role }) => role === 'usher');
export const hasPastorRole = (roles: RoleName[]) => roles.some(({ role }) => role === 'pastor');
// Mirrors getFinanceBranchIds in the API, which is what really decides.
export const canUseFinance = (roles: RoleName[]) => roles.some(({ role }) => role === 'superadmin');
export const canUseDoor = (roles: RoleName[]) => hasAdminRole(roles) || hasUsherRole(roles);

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
	if (hasPastorRole(roles)) return '/my-services';
	return hasUsherRole(roles) ? '/door' : '/';
}
