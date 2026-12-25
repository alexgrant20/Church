import { expect, test as base } from '@playwright/test';

export * from '@playwright/test';

/** A page that throws fails its test, even when it still looks right. */
export const test = base.extend({
	context: async ({ context }, use) => {
		const thrown: string[] = [];
		context.on('weberror', (error) => thrown.push(String(error.error().stack)));
		await use(context);
		expect(thrown).toEqual([]);
	}
});
