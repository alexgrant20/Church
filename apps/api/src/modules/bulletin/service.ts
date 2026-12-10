import type {
	Bulletin,
	BulletinHome,
	PublicService,
	PublicServiceDetail,
	SummaryTeaser
} from '@grii/shared';
import { z } from 'zod';
import { NotFoundError } from '../../errors';
import { servicesWithPublicSpeakerPhotos } from '../attachment/service';
import { listPublicEvents } from '../event/setup/public-service';
import { todayIn } from '../member/access';
import { branchByCode } from './branch-service';
import {
	currentAnnouncements,
	detailRow,
	publicBranches,
	weekServices,
	worshipRows
} from './repository';

const calendarDay = 86_400_000;
const worshipQuery = z.object({
	when: z.enum(['upcoming', 'past'], 'error_invalid').default('upcoming'),
	cursor: z
		.string('error_invalid')
		.transform((value) => value.split('/'))
		.pipe(
			z.tuple(
				[z.iso.datetime({ precision: 3, error: 'error_invalid' }), z.uuid('error_invalid')],
				'error_invalid'
			)
		)
		.optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});

type ServiceProjection = Awaited<ReturnType<typeof weekServices>>[number];
type SermonProjection = Awaited<ReturnType<typeof worshipRows>>[number];

function view(service: ServiceProjection, photos: Set<string>): PublicService {
	const { speakerId, speakerName, visitingName } = service;
	return {
		id: service.id,
		name: service.name,
		startsAt: service.startsAt.toISOString(),
		endsAt: service.endsAt.toISOString(),
		timezone: service.timezone,
		language: service.language,
		location: service.location,
		worshipLeader: service.worshipLeader,
		hostBranchName: service.hostBranchName,
		joint: service.joint,
		speaker:
			speakerId && speakerName
				? {
						name: speakerName,
						visiting: false,
						photoUrl: photos.has(service.id)
							? '/api/public/services/' + service.id + '/speaker-photo?size=thumb'
							: null
					}
				: visitingName
					? { name: visitingName, visiting: true, photoUrl: null }
					: null
	};
}

function teaser(service: SermonProjection, photos: Set<string>): SummaryTeaser {
	return {
		...view(service, photos),
		sermonTitle: service.sermonTitle,
		biblePassage: service.biblePassage,
		excerpt: service.excerpt
	};
}

function speakerPhotos(rows: (ServiceProjection | undefined)[], now: Date) {
	return servicesWithPublicSpeakerPhotos(
		rows.flatMap((row) => (row?.speakerId ? [row.id] : [])),
		now
	);
}

export { branchByCode } from './branch-service';

function weekEnding(today: string) {
	const date = new Date(today);
	date.setUTCDate(date.getUTCDate() + 6 - date.getUTCDay());
	return { from: today, to: date.toISOString().slice(0, 10) };
}

const branchQuery = z.object({
	search: z.string('error_invalid').trim().max(255, 'error_invalid').optional(),
	cursor: z
		.string('error_invalid')
		.max(264, 'error_invalid')
		.regex(/^[A-Z]{2,8}\//, 'error_invalid')
		.transform((value): [string, string] => {
			const endOfCode = value.indexOf('/');
			return [value.slice(endOfCode + 1), value.slice(0, endOfCode)];
		})
		.optional(),
	limit: worshipQuery.shape.limit
});

export async function listPublicBranches(query: unknown) {
	const { search, cursor, limit } = branchQuery.parse(query);
	const rows = await publicBranches(limit + 1, search, cursor);
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	return { items, nextCursor: last && rows.length > limit ? last.code + '/' + last.name : null };
}

export async function getBulletin(code: string): Promise<Bulletin> {
	const { id, branch } = await branchByCode(code);
	const now = new Date();
	const week = weekEnding(todayIn(branch.timezone, now));
	const [services, announcements, summaries] = await Promise.all([
		weekServices(id, branch.timezone, week.from, week.to),
		currentAnnouncements(id, week.from),
		worshipRows(id, { past: true, after: new Date(now.getTime() - 14 * calendarDay), before: now })
	]);
	const photos = await speakerPhotos([...services, ...summaries], now);
	return {
		branch,
		week,
		services: services.map((service) => view(service, photos)),
		announcements,
		summaries: summaries.map((summary) => teaser(summary, photos))
	};
}

export async function getHome(code: string): Promise<BulletinHome> {
	const { id, branch } = await branchByCode(code);
	const now = new Date();
	const [[next], announcements, [latest], { items: upcomingEvents }] = await Promise.all([
		worshipRows(id, { after: now, limit: 1 }),
		currentAnnouncements(id, todayIn(branch.timezone, now), 3),
		worshipRows(id, {
			past: true,
			after: new Date(now.getTime() - 60 * calendarDay),
			before: now,
			limit: 1
		}),
		listPublicEvents(id, { limit: 3 }, now)
	]);
	const photos = await speakerPhotos([next, latest], now);
	return {
		branch,
		nextService: next ? view(next, photos) : null,
		announcements,
		latestSummary: latest ? teaser(latest, photos) : null,
		upcomingEvents
	};
}

export async function listWorship(
	code: string,
	query: unknown
): Promise<{
	items: (PublicService | SummaryTeaser)[];
	nextCursor: string | null;
}> {
	const { when, cursor, limit } = worshipQuery.parse(query);
	const { id } = await branchByCode(code);
	const now = new Date();
	const past = when === 'past';
	const rows = await worshipRows(id, {
		past,
		...(past ? { before: now } : { after: now }),
		limit: limit + 1,
		cursor
	});
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	const photos = await speakerPhotos(page, now);
	return {
		items: page.map((service) => (past ? teaser(service, photos) : view(service, photos))),
		nextCursor: last && rows.length > limit ? last.startsAt.toISOString() + '/' + last.id : null
	};
}

export async function getPublicService(id: string): Promise<PublicServiceDetail> {
	const row = await detailRow(id);
	if (!row) throw new NotFoundError();
	const { summary, summaryUpdatedAt, ...service } = row;
	const photos = await speakerPhotos([service], new Date());
	return {
		...view(service, photos),
		sermonTitle: service.sermonTitle,
		biblePassage: service.biblePassage,
		summary,
		summaryUpdatedAt: summaryUpdatedAt?.toISOString() ?? null
	};
}
