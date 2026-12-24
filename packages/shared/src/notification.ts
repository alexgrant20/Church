import { z } from 'zod';
import { registrationListQuery } from './registration';

export const notificationListQuery = registrationListQuery.pick({ cursor: true, limit: true });

/** The ids of the first page on screen. They and all older ones are read; any other stays unread. */
export const notificationsReadInput = z.object({
	seen: z.array(z.uuid('error_invalid')).min(1, 'error_invalid').max(100, 'error_invalid')
});
