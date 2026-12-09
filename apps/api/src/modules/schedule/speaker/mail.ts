import type { Tx } from '../../../db/client';
import { enqueueMail } from '../../outbox/service';
import type { ServiceRow } from '../service/repository';
import { speakerEmails } from './repository';

type MailService = Pick<ServiceRow, 'startsAt' | 'name' | 'location' | 'speakerPersonId'> & {
	branchName: string;
	timezone: string;
};

function serviceLine(service: MailService) {
	const date = new Intl.DateTimeFormat('en-GB', {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: service.timezone
	}).formatToParts(service.startsAt);
	const parts = Object.fromEntries(date.map(({ type, value }) => [type, value]));
	const when = `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}`;
	return [when, service.name, service.branchName, service.location].filter(Boolean).join(' · ');
}

export const speakerMail = {
	published: (services: MailService[]) => ({
		subject: 'You are scheduled to preach',
		body: services.map(serviceLine).join('\n')
	}),
	changed: (before: MailService, after: MailService) => ({
		subject: 'Your preaching schedule changed',
		body: 'Previously: ' + serviceLine(before) + '\nNow: ' + serviceLine(after)
	}),
	removed: (service: MailService) => ({
		subject: 'You are no longer scheduled to preach',
		body: serviceLine(service)
	})
};

type Notice = { personId: string; subject: string; body: string };

async function enqueueNotices(tx: Tx, notices: Notice[]) {
	if (!notices.length) return;
	const rows = await speakerEmails(tx, [...new Set(notices.map(({ personId }) => personId))]);
	const emails = new Map(rows.map(({ id, email }) => [id, email]));
	await enqueueMail(
		tx,
		notices.flatMap(({ personId, ...notice }) => {
			const toEmail = emails.get(personId);
			return toEmail ? [{ ...notice, toEmail }] : [];
		})
	);
}

export function notifyPublished(tx: Tx, services: MailService[]) {
	const groups = new Map<string, MailService[]>();
	for (const service of services) {
		if (!service.speakerPersonId) continue;
		const group = groups.get(service.speakerPersonId) ?? [];
		group.push(service);
		groups.set(service.speakerPersonId, group);
	}
	return enqueueNotices(
		tx,
		[...groups].map(([personId, group]) => ({
			personId,
			...speakerMail.published(
				group.sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())
			)
		}))
	);
}

export function notifyServiceChange(
	tx: Tx,
	before: ServiceRow,
	after: ServiceRow,
	branch: { branchName: string; timezone: string }
) {
	if (before.status !== 'published') return;
	const notices: Notice[] = [];
	if (before.speakerPersonId !== after.speakerPersonId || after.deletedAt) {
		if (before.speakerPersonId)
			notices.push({
				personId: before.speakerPersonId,
				...speakerMail.removed({ ...before, ...branch })
			});
		if (after.speakerPersonId && !after.deletedAt)
			notices.push({
				personId: after.speakerPersonId,
				...speakerMail.published([{ ...after, ...branch }])
			});
	} else if (
		after.speakerPersonId &&
		(before.startsAt.getTime() !== after.startsAt.getTime() ||
			before.endsAt.getTime() !== after.endsAt.getTime())
	) {
		notices.push({
			personId: after.speakerPersonId,
			...speakerMail.changed({ ...before, ...branch }, { ...after, ...branch })
		});
	}
	return enqueueNotices(tx, notices);
}
