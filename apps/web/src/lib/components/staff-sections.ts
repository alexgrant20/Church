import Users from '@lucide/svelte/icons/users';
import Church from '@lucide/svelte/icons/church';
import Contact from '@lucide/svelte/icons/contact';
import Inbox from '@lucide/svelte/icons/inbox';
import { m } from '$lib/paraglide/messages.js';

export function staffSections(superadmin: boolean) {
	const people = { href: '/people', label: m.people(), icon: Users };
	const registrations = { href: '/registrations', label: m.registrations(), icon: Inbox };
	if (!superadmin) return [people, registrations];
	return [
		people,
		registrations,
		{ href: '/branches', label: m.branches(), icon: Church },
		{ href: '/staff', label: m.staff(), icon: Contact }
	];
}
