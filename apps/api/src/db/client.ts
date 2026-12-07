import { drizzle } from 'drizzle-orm/postgres-js';
import { config } from '../config';

const url = config.NODE_ENV === 'test' ? config.TEST_DATABASE_URL : config.DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL is required in test mode');

export const db = drizzle({ connection: { url, onnotice: () => {} }, casing: 'snake_case' });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function inTransaction<T>(work: (tx: Tx) => Promise<T>) {
	return db.transaction(work);
}
