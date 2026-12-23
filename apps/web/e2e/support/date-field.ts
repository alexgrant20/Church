import type { Locator, Page } from '@playwright/test';

/** Types a local date ("2027-02-10T17:40"), or a time ("17:40"), into the parts of the field. */
export async function fillDate(scope: Page | Locator, label: string, value: string) {
	const [time, date] = value.split('T').reverse();
	const [hour, minute] = time.split(':');
	const [year, month, day] = date?.split('-') ?? [];
	const field = scope.getByRole('group', { name: label, exact: true });
	for (const [part, digits] of Object.entries({ day, month, year, hour, minute }))
		if (digits)
			await field
				.getByRole('spinbutton', { name: new RegExp('^' + part, 'i') })
				.pressSequentially(digits);
}
