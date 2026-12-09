import { expect, test } from 'bun:test';
import { landingPath } from '../api/staff-access';
import { staffSections } from './staff-sections';

test('login opens the workspace allowed by the roles', () => {
	expect(landingPath([{ role: 'pastor' }])).toBe('/my-services');
	expect(landingPath([{ role: 'pastor' }, { role: 'superadmin' }])).toBe('/people');
	expect(landingPath([])).toBe('/');
});

test('pastor navigation starts with My services and shows People', () => {
	expect(staffSections([{ role: 'pastor' }]).map(({ href }) => href)).toEqual([
		'/my-services',
		'/people'
	]);
});

test('a pastor who administers a branch gets both sets of sections', () => {
	expect(
		staffSections([{ role: 'pastor' }, { role: 'branch_admin' }]).map(({ href }) => href)
	).toEqual(['/my-services', '/people', '/registrations', '/services', '/announcements']);
});
