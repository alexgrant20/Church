import { api, call } from '../../api/api';
import { m } from '$lib/paraglide/messages.js';

export function loadStaff(cursor: string | null) {
	return call(api.staff.get({ query: { cursor: cursor ?? undefined, limit: 50 } }));
}

export type StaffPerson = Awaited<ReturnType<typeof loadStaff>>['items'][number];
export type StaffRole = StaffPerson['roles'][number];

export function roleLabel(role: StaffRole) {
	const code = role.branchCode ?? m.missing_value();
	if (role.role === 'pastor') return m.pastor_scope({ code });
	if (role.role === 'usher') return m.usher_scope({ code });
	return role.role === 'superadmin' ? m.superadmin() : m.branch_admin_scope({ code });
}
