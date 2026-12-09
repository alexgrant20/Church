import Users from '@lucide/svelte/icons/users';
import Church from '@lucide/svelte/icons/church';
import Contact from '@lucide/svelte/icons/contact';
import Inbox from '@lucide/svelte/icons/inbox';
import CalendarDays from '@lucide/svelte/icons/calendar-days';
import CalendarCheck from '@lucide/svelte/icons/calendar-check';
import Megaphone from '@lucide/svelte/icons/megaphone';
import { m } from '$lib/paraglide/messages.js';
import { hasAdminRole, type RoleName } from '$lib/api/staff-access';

export function staffSections(roles: RoleName[]) {
	const pastor = roles.some(({ role }) => role === 'pastor');
	const admin = hasAdminRole(roles);
	const superadmin = roles.some(({ role }) => role === 'superadmin');
	return [
		...(pastor ? [{ href: '/my-services', label: m.my_services(), icon: CalendarCheck }] : []),
		...(pastor || admin ? [{ href: '/people', label: m.people(), icon: Users }] : []),
		...(admin
			? [
					{ href: '/registrations', label: m.registrations(), icon: Inbox },
					{ href: '/services', label: m.bulletin_services(), icon: CalendarDays },
					{ href: '/announcements', label: m.bulletin_announcements(), icon: Megaphone }
				]
			: []),
		...(superadmin
			? [
					{ href: '/branches', label: m.branches(), icon: Church },
					{ href: '/staff', label: m.staff(), icon: Contact }
				]
			: [])
	];
}
