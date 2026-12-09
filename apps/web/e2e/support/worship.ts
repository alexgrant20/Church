import { expect, type APIRequestContext } from '@playwright/test';

export function churchDate(days = 0) {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
		new Date(Date.now() + days * 86_400_000)
	);
}

export async function branchId(request: APIRequestContext, code = 'JKT') {
	const result = await request.get('/api/branches');
	expect(result.ok()).toBe(true);
	const { items } = (await result.json()) as { items: { code: string; id: string }[] };
	return items.find((branch) => branch.code === code)!.id;
}

export async function seedService(
	request: APIRequestContext,
	branch: string,
	options: {
		name: string;
		days: number;
		startTime?: string;
		endTime?: string;
		draft?: boolean;
		sermon?: { title: string; body: string };
	}
) {
	const path = '/api/branches/' + branch + '/services';
	const created = await request.post(path, {
		data: {
			name: options.name,
			date: churchDate(options.days),
			startTime: options.startTime ?? '08:00',
			endTime: options.endTime ?? '09:00',
			language: 'en',
			location: 'Main hall',
			visitingSpeakerName: options.draft ? undefined : 'Rev. Daniel Hartono'
		}
	});
	expect(created.ok(), await created.text()).toBe(true);
	const service = (await created.json()) as { id: string; updatedAt: string };
	if (options.draft) return service.id;
	const published = await request.post(path + '/publish', { data: { ids: [service.id] } });
	expect(await published.json()).toMatchObject({ published: 1 });
	if (options.sermon) {
		const url = '/api/services/' + service.id + '/sermon';
		const { updatedAt } = await (await request.get(url)).json();
		const saved = await request.patch(url, {
			data: {
				sermonTitle: options.sermon.title,
				biblePassage: 'John 14:25–31',
				summary: options.sermon.body,
				updatedAt
			}
		});
		expect(saved.ok(), await saved.text()).toBe(true);
	}
	return service.id;
}

export async function seedAnnouncement(request: APIRequestContext, branch: string, title: string) {
	const response = await request.post('/api/branches/' + branch + '/announcements', {
		data: {
			title,
			body: 'Please join us in the main hall.',
			showFrom: churchDate(-1),
			showUntil: churchDate(7)
		}
	});
	expect(response.ok(), await response.text()).toBe(true);
}
