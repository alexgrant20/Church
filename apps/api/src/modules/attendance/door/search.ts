import { loginRequestInput } from '@grii/shared';
import { z } from 'zod';
import { ValidationError } from '../../../errors';
import { todayIn } from '../../member/access';
import { checkInPersonView } from '../person-view';
import { searchPageSize, searchPeopleRows, type SearchCursor } from '../search-repository';
import type { AttendanceService } from '../service-repository';

const cursorShape = z.tuple([z.union([z.literal(0), z.literal(1)]), z.string().max(255), z.uuid()]);

function searchCursor(cursor: string): SearchCursor {
	try {
		return cursorShape.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
	} catch {
		throw new ValidationError({ cursor: 'error_invalid' });
	}
}

export async function doorPeoplePage(
	service: Pick<AttendanceService, 'branchId' | 'timezone'> & { id: string | null },
	q: string,
	cursor: string | undefined,
	now: Date
) {
	const id = loginRequestInput.shape.memberId.safeParse(q);
	if (!id.success && (q.match(/\p{L}/gu)?.length ?? 0) < 3)
		throw new ValidationError({ q: 'error_search_too_short' });
	const rows = await searchPeopleRows(
		service,
		todayIn(service.timezone, now),
		q,
		id.data,
		cursor ? searchCursor(cursor) : undefined
	);
	const page = rows.slice(0, searchPageSize);
	const last = page.at(-1);
	const nextCursor =
		last && rows.length > searchPageSize
			? Buffer.from(JSON.stringify([last.rank, last.fullName, last.personId])).toString('base64url')
			: null;
	const items = page.map(checkInPersonView);
	return { items, nextCursor };
}
