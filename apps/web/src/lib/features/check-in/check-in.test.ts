import { expect, test } from 'bun:test';
import { defaultSelection } from './check-in';

test('the default selection includes everyone who has yet to check in', () => {
	expect(
		defaultSelection([
			{ personId: 'first', checkedIn: false },
			{ personId: 'arrived', checkedIn: true },
			{ personId: 'last', checkedIn: false }
		])
	).toEqual(['first', 'last']);
});
