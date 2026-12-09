import { asset, resolve } from '$app/paths';
import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime.js';
import { serviceDay, type ServiceCardData } from '$lib/components/service-format';
import type { PlanningColumn, PlanningRow } from '$lib/features/schedule/PlanningGrid.svelte';

export const screenLabels = {
	'member-home': m.sample_member_home,
	'guest-home': m.sample_guest_home,
	worship: m.nav_worship,
	me: m.nav_me,
	bulletin: m.bulletin_title,
	summary: m.sermon_summary,
	'planning-grid': m.planning_grid,
	'sermon-editor': m.sermon_editor,
	'my-services': m.my_services
};
export type Screen = keyof typeof screenLabels;
export const screens = Object.keys(screenLabels) as Screen[];
export function previewUrl(screen: Screen) {
	return resolve('/styleguide/screens') + '?screen=' + screen + '#' + screen;
}

export const timeZone = 'Asia/Jakarta';
export const church = m.sample_church();
export const churches = [
	church,
	m.sample_branch_central(),
	m.sample_branch_bintaro(),
	m.sample_branch_kemayoran()
];
export const portrait = asset('/styleguide/sample-profile.webp');
export const pastor = { name: m.sample_pastor(), visiting: false };
export const visiting = { name: m.sample_guest_speaker(), visiting: true };
export const member = m.sample_budi();

export const household = [
	{ name: member, relation: m.sample_household_relation_self(), photo: portrait },
	{ name: m.sample_spouse(), relation: m.sample_household_relation_spouse() },
	{ name: m.sample_child(), relation: m.sample_household_relation_child() }
];

const week = new Date('2026-12-13T00:00:00+07:00');
const elapsedDay = 24 * 60 * 60 * 1000;
const branchTime = (day: number, hour = 0) => new Date(+week + day * elapsedDay + hour * 3_600_000);

export function period(days: number, offset = 0) {
	const formatter = new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-GB' : getLocale(), {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone
	});
	return formatter.formatRange(branchTime(offset), branchTime(offset + days - 1));
}

const slots = [
	{
		name: m.sample_service_morning(),
		language: 'id',
		location: m.sample_auditorium(),
		speaker: pastor
	},
	{
		name: m.sample_service_english(),
		language: 'en',
		location: m.sample_chapel(),
		speaker: visiting
	},
	{
		name: m.sample_service_mandarin(),
		language: 'zh',
		location: m.sample_chapel(),
		speaker: pastor
	},
	{
		name: m.sample_service_family(),
		language: 'id',
		location: m.sample_fellowship_hall(),
		speaker: visiting
	}
] satisfies Omit<ServiceCardData, 'startsAt' | 'endsAt'>[];

function serviceOn(day: number, slot: number): ServiceCardData {
	const hour = [8, 10, 13, 17][slot];
	return { ...slots[slot], startsAt: branchTime(day, hour), endsAt: branchTime(day, hour + 2) };
}

export const services = [
	serviceOn(0, 0),
	serviceOn(0, 1),
	serviceOn(0, 2),
	{ ...serviceOn(3, 3), name: m.sample_service_prayer() },
	{ ...serviceOn(6, 3), name: m.sample_service_thanksgiving() }
];
export const printServices = Array.from({ length: 5 }, (_, day) =>
	slots.map((_, slot) => {
		const service = serviceOn(day, slot);
		return day && slot === 0 ? { ...service, name: m.sample_service_morning_general() } : service;
	})
).flat();

export const sermon = {
	title: m.sample_sermon_title(),
	passage: m.sample_sermon_passage(),
	excerpt: m.sample_sermon_excerpt(),
	body: m.sample_sermon_body(),
	date: branchTime(-7, 8),
	speaker: pastor
};
export const summaries = [
	sermon,
	{
		...sermon,
		title: m.sample_sermon_second(),
		date: branchTime(-14, 8),
		excerpt: m.sample_sermon_second_excerpt()
	}
];

export const announcements = [
	{
		title: m.sample_announcement_choir(),
		body: m.sample_announcement_choir_body(),
		eventDate: '2026-12-13'
	},
	{
		title: m.sample_announcement_title(),
		body: m.sample_announcement_body(),
		eventDate: '2026-12-16'
	},
	{
		title: m.sample_announcement_bible(),
		body: m.sample_announcement_bible_body(),
		eventDate: '2026-12-18'
	},
	{
		title: m.sample_announcement_class(),
		body: m.sample_announcement_class_body(),
		eventDate: '2026-12-20'
	},
	{
		title: m.sample_announcement_prayer(),
		body: m.sample_announcement_prayer_body(),
		eventDate: '2026-12-20'
	},
	{
		title: m.sample_announcement_volunteers(),
		body: m.sample_announcement_volunteers_body(),
		eventDate: '2026-12-20'
	},
	{
		title: m.sample_announcement_children(),
		body: m.sample_announcement_children_body(),
		eventDate: '2026-12-21'
	},
	{
		title: m.sample_announcement_books(),
		body: m.sample_announcement_books_body(),
		eventDate: '2026-12-21'
	},
	{
		title: m.sample_announcement_youth(),
		body: m.sample_announcement_youth_body(),
		eventDate: '2026-12-22'
	},
	{
		title: m.sample_announcement_office(),
		body: m.sample_announcement_office_body(),
		eventDate: '2026-12-22'
	},
	{
		title: m.sample_announcement_service(),
		body: m.sample_announcement_service_body(),
		eventDate: '2026-12-23'
	},
	{
		title: m.sample_announcement_welcome(),
		body: m.sample_announcement_welcome_body(),
		eventDate: '2026-12-23'
	}
];

export const gridColumns: PlanningColumn[] = [
	...slots.slice(0, 3),
	{
		name: m.sample_service_thanksgiving(),
		location: m.sample_auditorium()
	}
].map(({ name, location }) => ({ name, detail: location }));

export function gridRows(offset = 0): PlanningRow[] {
	return Array.from({ length: 13 }, (_, row) => ({
		date: serviceDay(branchTime(offset + 7 * row), timeZone),
		cells: gridColumns.map((_, col) => {
			if (col === 3 && row !== 1) return null;
			const joint = col === 3;
			let speaker = row < 3 && col === 0 ? pastor : null;
			if (row === 0 && col === 1) speaker = visiting;
			return {
				speaker: joint ? visiting : speaker,
				worshipLeader: speaker ? m.sample_worship_leader() : null,
				status: joint || (row === 0 && col < 2) ? 'published' : 'draft',
				joint,
				editable: !joint
			};
		})
	}));
}

export const assignments = {
	upcoming: [
		{ service: services[0], branch: church, hasSummary: false },
		{ service: services[2], branch: m.sample_branch_central(), hasSummary: false },
		{ service: services[4], branch: church, hasSummary: false }
	],
	past: [
		{ service: serviceOn(-7, 0), branch: church, hasSummary: true },
		{ service: serviceOn(-14, 1), branch: m.sample_branch_bintaro(), hasSummary: false }
	]
};
