import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedMemberFamily } from '../support/member';
import { auditPage } from '../support/style-audit';
import { branchId, seedAnnouncement, seedService } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let member: Awaited<ReturnType<typeof signIn>>;
let summaryId: string;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const branch = await branchId(request);
	await seedService(request, branch, { name: 'Sunday worship', days: 0 });
	await seedService(request, branch, { name: 'Upcoming worship', days: 1 });
	summaryId = await seedService(request, branch, {
		name: 'Earlier worship',
		days: -1,
		sermon: {
			title: 'The peace Christ gives',
			body: 'Christ gives his peace to a troubled people. His promise teaches us where to turn when our hearts are afraid.\n\n## Peace grounded in Christ\n\nLet not your hearts be troubled, neither let them be afraid.'
		}
	});
	await seedAnnouncement(request, branch, 'Choir rehearsal');
	await seedAnnouncement(request, branch, 'Church prayer meeting');
	const family = await seedMemberFamily(request, mail, branch);
	member = await signIn(request, mail, family.emails.parent);
});

test.afterAll(async () => {
	await mail?.close();
});

for (const theme of ['light', 'dark'] as const) {
	for (const width of [390, 1280]) {
		test(
			'public and member screens at ' + width + 'px in ' + theme,
			async ({ page, context }, info) => {
				test.setTimeout(60_000);
				await page.setViewportSize({ width, height: 900 });
				await page.emulateMedia({ colorScheme: theme });
				await page.addInitScript(() => localStorage.setItem('grii.branch', 'JKT'));

				const screens = [
					{ name: 'home', path: '/', ready: 'The peace Christ gives', heading: true },
					{ name: 'worship', path: '/worship', ready: 'The peace Christ gives', heading: true },
					{
						name: 'summary',
						path: '/worship/' + summaryId,
						ready: 'The peace Christ gives',
						heading: true
					},
					{ name: 'bulletin', path: '/bulletin/JKT', ready: 'Choir rehearsal', heading: true },
					{ name: 'picker', path: '/choose-church', ready: 'Choose your church', heading: false }
				];
				for (const screen of screens) {
					await page.goto(screen.path);
					const ready = screen.heading
						? page.getByRole('heading', { name: screen.ready })
						: page.getByRole('dialog', { name: screen.ready });
					await expect(ready).toBeVisible();
					expect(await auditPage(page), screen.name).toEqual([]);
					await page.screenshot({ path: info.outputPath(screen.name + '.png'), fullPage: true });
					await page.addStyleTag({ content: 'html { font-size: 200%; }' });
					expect(await auditPage(page), screen.name + ' at 200%').toEqual([]);
				}
				await context.addCookies(member);
				await page.goto('/me');
				const profile = page.getByRole('region', { name: 'Profile' });
				await expect(profile.getByRole('button', { name: 'Change photo' })).toBeVisible();
				expect(await auditPage(page), 'Me').toEqual([]);
				await page.screenshot({ path: info.outputPath('me.png'), fullPage: true });
				await page.addStyleTag({ content: 'html { font-size: 200%; }' });
				expect(await auditPage(page), 'Me at 200%').toEqual([]);
				await profile.getByRole('button', { name: 'Change photo' }).click();
				await expect(page.getByRole('dialog', { name: 'Change photo' })).toBeVisible();
				expect(await auditPage(page), 'photo sheet at 200%').toEqual([]);
			}
		);
	}
}
