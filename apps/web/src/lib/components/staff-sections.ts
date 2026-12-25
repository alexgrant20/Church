import Users from '@lucide/svelte/icons/users';
import Church from '@lucide/svelte/icons/church';
import Contact from '@lucide/svelte/icons/contact';
import Inbox from '@lucide/svelte/icons/inbox';
import CalendarDays from '@lucide/svelte/icons/calendar-days';
import CalendarCheck from '@lucide/svelte/icons/calendar-check';
import Ticket from '@lucide/svelte/icons/ticket';
import Megaphone from '@lucide/svelte/icons/megaphone';
import DoorOpen from '@lucide/svelte/icons/door-open';
import Settings from '@lucide/svelte/icons/settings';
import CreditCard from '@lucide/svelte/icons/credit-card';
import Wallet from '@lucide/svelte/icons/wallet';
import { m } from '$lib/paraglide/messages.js';
import { canUseFinance, hasAdminRole, hasUsherRole, type RoleName } from '$lib/api/staff-access';

type Section = { href: string; label: string; icon: typeof Users; waiting?: number };

export function staffSections(roles: RoleName[], waitingRegistrations = 0): Section[] {
	const pastor = roles.some(({ role }) => role === 'pastor');
	const admin = hasAdminRole(roles);
	const superadmin = roles.some(({ role }) => role === 'superadmin');
	return [
		...(pastor ? [{ href: '/my-services', label: m.my_services(), icon: CalendarCheck }] : []),
		...(pastor && hasUsherRole(roles) ? [{ href: '/door', label: m.door(), icon: DoorOpen }] : []),
		...(pastor || admin ? [{ href: '/people', label: m.people(), icon: Users }] : []),
		...(admin
			? [
					{
						href: '/registrations',
						label: m.registrations(),
						icon: Inbox,
						waiting: waitingRegistrations
					},
					{ href: '/services', label: m.bulletin_services(), icon: CalendarDays }
				]
			: []),
		...(pastor || admin ? [{ href: '/event-setup', label: m.nav_events(), icon: Ticket }] : []),
		...(admin
			? [{ href: '/announcements', label: m.bulletin_announcements(), icon: Megaphone }]
			: []),
		...(canUseFinance(roles) ? [{ href: '/finance', label: m.finance(), icon: Wallet }] : []),
		...(superadmin
			? [
					{ href: '/branches', label: m.branches(), icon: Church },
					{ href: '/staff', label: m.staff(), icon: Contact }
				]
			: []),
		...(admin
			? [
					{ href: '/settings', label: m.settings(), icon: Settings },
					{ href: '/ushers', label: m.ushers(), icon: DoorOpen }
				]
			: []),
		...(superadmin
			? [{ href: '/settings/payment-accounts', label: m.payment_accounts(), icon: CreditCard }]
			: [])
	];
}
