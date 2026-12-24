import { z } from 'zod';
import { registrationListQuery } from './registration';

export const notificationListQuery = registrationListQuery.pick({ cursor: true, limit: true });

/** The newest id on screen; anything that arrived after it stays unread. */
export const notificationsReadInput = z.object({ upTo: z.uuid('error_invalid') });
