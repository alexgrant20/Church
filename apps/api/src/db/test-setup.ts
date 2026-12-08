import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

// Workspace test runs start in apps/api, outside Bun's lookup path for the root fixture.
loadEnvFile(resolve(import.meta.dir, '../../../../.env.test'));

export function assertTestDatabaseUrl(url: string | undefined) {
	if (!url || !new URL(url).pathname.endsWith('_test')) {
		throw new Error('TEST_DATABASE_URL must name a *_test database');
	}
}

async function prepareTestDatabase() {
	const { config } = await import('../config');
	if (config.NODE_ENV !== 'test') throw new Error('Database helpers require NODE_ENV=test');
	assertTestDatabaseUrl(config.TEST_DATABASE_URL);
	const { db } = await import('./client');
	const migrationsFolder = resolve(import.meta.dir, '../../drizzle');
	if (existsSync(migrationsFolder)) await migrate(db, { migrationsFolder });
	return db;
}

let prepared: ReturnType<typeof prepareTestDatabase>;

export async function resetDb() {
	const db = await (prepared ??= prepareTestDatabase());
	// Truncate FK-related tables together; keep Drizzle's migration schema and the
	// location reference tables the migration seeds.
	await db.execute(sql`
		do $$
		declare targets text;
		begin
			select string_agg(format('%I.%I', schemaname, tablename), ', ')
			into targets from pg_catalog.pg_tables
			where schemaname = 'public' and tablename not in ('provinces', 'cities');
			if targets is not null then
				execute 'truncate table ' || targets || ' restart identity';
			end if;
			alter sequence member_id_seq restart;
		end $$;
	`);
}

export async function withTestApp() {
	await (prepared ??= prepareTestDatabase());
	const { createApp } = await import('../app');
	return createApp();
}
