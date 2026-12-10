import CalendarDays from '@lucide/svelte/icons/calendar-days';
import House from '@lucide/svelte/icons/house';
import BookOpen from '@lucide/svelte/icons/book-open';
import User from '@lucide/svelte/icons/user';
import LogIn from '@lucide/svelte/icons/log-in';
import { m } from '../paraglide/messages.js';

export function bottomBarItems(signedIn: boolean) {
	return [
		{ href: '/', label: m.nav_home(), icon: House },
		{ href: '/worship', label: m.nav_worship(), icon: BookOpen },
		{ href: '/events', label: m.nav_events(), icon: CalendarDays },
		signedIn
			? { href: '/me', label: m.nav_me(), icon: User }
			: { href: '/login', label: m.sign_in(), icon: LogIn }
	];
}

export function isBottomBarActive(pathname: string, href: string) {
	if (href === '/events' && (pathname === '/bookings' || pathname.startsWith('/bookings/')))
		return true;
	return pathname === href || (href !== '/' && pathname.startsWith(href + '/'));
}
