import { expect, test } from 'bun:test';
import { landingPath } from '../api/staff-access';
import { staffSections } from './staff-sections';

test('login opens the workspace allowed by the roles', () => {
	expect(landingPath([{ role: 'pastor' }])).toBe('/my-services');
	expect(landingPath([{ role: 'pastor' }, { role: 'usher' }])).toBe('/my-services');
	expect(landingPath([{ role: 'usher' }])).toBe('/door');
	expect(landingPath([{ role: 'pastor' }, { role: 'superadmin' }])).toBe('/people');
	expect(landingPath([])).toBe('/');
});

test('pastor navigation starts with My services and shows People and Events', () => {
	expect(staffSections([{ role: 'pastor' }]).map(({ href }) => href)).toEqual([
		'/my-services',
		'/people',
		'/event-setup'
	]);
});

test('a pastor who administers a branch gets both sets of sections', () => {
	expect(
		staffSections([{ role: 'pastor' }, { role: 'branch_admin' }]).map(({ href }) => href)
	).toEqual([
		'/my-services',
		'/people',
		'/registrations',
		'/services',
		'/event-setup',
		'/announcements',
		'/settings',
		'/ushers'
	]);
});

test('only the registrations section shows waiting work', () => {
	const waiting = staffSections([{ role: 'branch_admin' }], 3).filter(({ waiting }) => waiting);
	expect(waiting).toMatchObject([{ href: '/registrations', waiting: 3 }]);
});

test('settings and usher management follow staff role scope', () => {
	const links = (role: string) => staffSections([{ role }]).map(({ href }) => href);
	expect(links('branch_admin')).toContain('/settings');
	expect(links('branch_admin')).toContain('/ushers');
	expect(links('branch_admin')).not.toContain('/settings/payment-accounts');
	expect(links('superadmin')).toContain('/settings/payment-accounts');
	expect(links('superadmin')).toContain('/finance');
	expect(links('branch_admin')).not.toContain('/finance');
	expect(links('usher')).toEqual([]);
	expect(staffSections([{ role: 'pastor' }, { role: 'usher' }]).map(({ href }) => href)).toContain(
		'/door'
	);
});
