import { expect, test } from 'bun:test';
import { bottomBarItems, isBottomBarActive } from './bottom-bar';

test('guests see Home, Worship, Events, and Sign in', () => {
	expect(bottomBarItems(false).map(({ label }) => String(label))).toEqual([
		'Home',
		'Worship',
		'Events',
		'Sign in'
	]);
});

test('members see four destinations and subroutes keep their current destination', () => {
	expect(bottomBarItems(true).map(({ label }) => String(label))).toEqual([
		'Home',
		'Worship',
		'Events',
		'Me'
	]);
	expect(isBottomBarActive('/me/household', '/me')).toBe(true);
	expect(isBottomBarActive('/member', '/me')).toBe(false);
	expect(isBottomBarActive('/worship', '/')).toBe(false);
});

test.each(['/events', '/events/123', '/bookings/9'])('Events is current on %s', (path) => {
	expect(isBottomBarActive(path, '/events')).toBe(true);
});
