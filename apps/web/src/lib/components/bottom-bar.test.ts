import { expect, test } from 'bun:test';
import { bottomBarItems, isBottomBarActive } from './bottom-bar';

test('guests see Home, Worship, and Sign in', () => {
	expect(bottomBarItems(false).map(({ label }) => String(label))).toEqual([
		'Home',
		'Worship',
		'Sign in'
	]);
});

test('members see Me and subroutes keep their current destination', () => {
	expect(bottomBarItems(true).map(({ label }) => String(label))).toEqual(['Home', 'Worship', 'Me']);
	expect(isBottomBarActive('/me/household', '/me')).toBe(true);
	expect(isBottomBarActive('/member', '/me')).toBe(false);
	expect(isBottomBarActive('/worship', '/')).toBe(false);
});
