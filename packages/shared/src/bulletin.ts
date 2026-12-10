import type { EventSummary } from './event';

export type PublicBranch = { code: string; name: string; timezone: string };

export type PublicService = {
	id: string;
	name: string;
	startsAt: string;
	endsAt: string;
	timezone: string;
	language: 'id' | 'en' | 'zh';
	location: string | null;
	worshipLeader: string | null;
	hostBranchName: string;
	joint: boolean;
	speaker: { name: string; photoUrl: string | null; visiting: boolean } | null;
};

export type PublicServiceDetail = PublicService & {
	sermonTitle: string | null;
	biblePassage: string | null;
	summary: string | null;
	summaryUpdatedAt: string | null;
};

export type SummaryTeaser = PublicService &
	Pick<PublicServiceDetail, 'sermonTitle' | 'biblePassage'> & { excerpt: string | null };

export type PublicAnnouncement = {
	id: string;
	title: string;
	body: string;
	eventDate: string | null;
	linkUrl: string | null;
	showFrom: string;
	showUntil: string;
};

export type Bulletin = {
	branch: PublicBranch;
	week: { from: string; to: string };
	services: PublicService[];
	announcements: PublicAnnouncement[];
	summaries: SummaryTeaser[];
};

export type BulletinHome = {
	branch: PublicBranch;
	nextService: PublicService | null;
	announcements: PublicAnnouncement[];
	latestSummary: SummaryTeaser | null;
	upcomingEvents: EventSummary[];
};
