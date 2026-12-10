import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { attachments, branches, events } from '../../db/schema';
import { liveAttachment, photoFiles } from './repository';

export async function eventCover(id: string, scope: 'published' | 'all' | string[]) {
	const allowed =
		scope === 'published'
			? eq(events.status, 'published')
			: scope === 'all'
				? undefined
				: inArray(events.branchId, scope);
	const [row] = await db
		.select(photoFiles)
		.from(events)
		.innerJoin(branches, and(eq(branches.id, events.branchId), isNull(branches.deletedAt)))
		.innerJoin(attachments, and(eq(attachments.ownerId, events.id), liveAttachment('event_cover')))
		.where(and(eq(events.id, id), isNull(events.deletedAt), allowed));
	return row;
}
