import { sql } from 'drizzle-orm';
import { timestamp } from 'drizzle-orm/pg-core';

export function updatedAt(current = sql`updated_at`) {
	// Each accepted edit needs a distinct version, even within one clock tick.
	return timestamp({ withTimezone: true, precision: 3 })
		.defaultNow()
		.$onUpdate(() => sql`greatest(clock_timestamp(), ${current} + interval '1 millisecond')`)
		.notNull();
}
