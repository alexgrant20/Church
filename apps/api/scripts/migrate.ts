import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { db } from '../src/db/client';

try {
	await migrate(db, { migrationsFolder: resolve(import.meta.dir, '../drizzle') });
} finally {
	await db.$client.end();
}
