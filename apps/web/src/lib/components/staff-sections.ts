import Users from '@lucide/svelte/icons/users';
import Church from '@lucide/svelte/icons/church';
import Contact from '@lucide/svelte/icons/contact';
import { m } from '$lib/paraglide/messages.js';

export function staffSections(superadmin: boolean) {
	const people = { href: '/people', label: m.people(), icon: Users };
	if (!superadmin) return [people];
	return [
		people,
		{ href: '/branches', label: m.branches(), icon: Church },
		{ href: '/staff', label: m.staff(), icon: Contact }
	];
}
