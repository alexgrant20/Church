import type { Tx } from '../../../db/client';
import { notify, type Notice } from '../../notification/service';
import type { Texts } from '../../notification/texts';
import { formatMove, formatWhen } from '../../notification/when';
import type { ServiceRow } from '../service/repository';

type Branch = { branchName: string; timezone: string };
type BranchService = Branch &
	Pick<ServiceRow, 'id' | 'startsAt' | 'name' | 'location' | 'speakerPersonId'>;
type Timed = BranchService & Pick<ServiceRow, 'endsAt'>;

const bodyLine = (when: string, service: BranchService) =>
	[when, service.name, service.branchName, service.location].filter(Boolean).join(' · ');

const serviceLines =
	(services: BranchService[]) =>
	({ locale }: Texts) =>
		services
			.map((service) =>
				bodyLine(formatWhen(service.startsAt, service.timezone, locale, true), service)
			)
			.join('\n');

const spot = ({ startsAt, name, branchName, timezone }: BranchService) => ({
	startsAt: startsAt.toISOString(),
	service: name,
	branch: branchName,
	timezone
});

function scheduled(personId: string, services: BranchService[]): Notice {
	return {
		personId,
		kind: 'preaching_scheduled',
		data: { serviceId: services[0].id, count: services.length, ...spot(services[0]) },
		body: serviceLines(services)
	};
}

function removed(personId: string, service: BranchService): Notice {
	return {
		personId,
		kind: 'preaching_removed',
		data: spot(service),
		body: serviceLines([service])
	};
}

function changed(personId: string, before: Timed, after: Timed): Notice {
	const times = ({ startsAt, endsAt }: Timed) => ({
		startsAt: startsAt.toISOString(),
		endsAt: endsAt.toISOString()
	});
	const { branchName: branch, timezone } = after;
	const move = { before: times(before), after: times(after), timezone };
	return {
		personId,
		kind: 'preaching_changed',
		data: { serviceId: after.id, branch, ...move },
		body: (texts) => {
			const { from, to } = formatMove(move, texts.locale, true);
			return texts.preachingMoved(bodyLine(from, before), bodyLine(to, after));
		}
	};
}

export function notifyPublished(tx: Tx, services: BranchService[]) {
	const groups = Map.groupBy(services, ({ speakerPersonId }) => speakerPersonId);
	return notify(
		tx,
		[...groups].flatMap(([personId, group]) =>
			personId
				? [
						scheduled(
							personId,
							group.sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())
						)
					]
				: []
		)
	);
}

export function notifyServiceChange(tx: Tx, before: ServiceRow, after: ServiceRow, row: Branch) {
	if (before.status !== 'published') return;
	const branch = { branchName: row.branchName, timezone: row.timezone };
	const was = { ...before, ...branch };
	const is = { ...after, ...branch };
	const from = before.speakerPersonId;
	const to = after.deletedAt ? null : after.speakerPersonId;
	const notices: Notice[] = [];
	if (from !== to) {
		if (from) notices.push(removed(from, was));
		if (to) notices.push(scheduled(to, [is]));
	} else if (
		to &&
		(before.startsAt.getTime() !== after.startsAt.getTime() ||
			before.endsAt.getTime() !== after.endsAt.getTime())
	) {
		notices.push(changed(to, was, is));
	}
	return notify(tx, notices);
}
