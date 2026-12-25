import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { config } from '../config';
import { ValidationError } from '../errors';

const url = config.NODE_ENV === 'test' ? config.TEST_DATABASE_URL : config.DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL is required in test mode');

export const db = drizzle({
	connection: { url, max: config.DATABASE_POOL_SIZE, onnotice: () => {} },
	casing: 'snake_case'
});
export const bookingDb = drizzle({
	client: new Proxy(db.$client, {
		get(client, key, receiver) {
			if (key !== 'begin') return Reflect.get(client, key, receiver);
			return <T>(work: (sql: postgres.TransactionSql) => Promise<T>) =>
				client.begin((sql) => {
					const query = sql.unsafe;
					// Reuse plans on this hot path to avoid PostgreSQL's separate describe round trip.
					sql.unsafe = (text, params) => query(text, params, { prepare: !!params?.length });
					return work(sql);
				});
		}
	}),
	casing: 'snake_case'
});

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const uniqueFieldErrors: Record<string, Record<string, string>> = {
	people_one_head_per_household: { householdRelation: 'error_head_exists' },
	// The reply never names the person who holds the number.
	people_identity_live: { identityNumber: 'error_identity_unavailable' },
	booking_people_one_per_event: { people: 'error_already_booked' },
	people_email_live: { email: 'error_email_taken' },
	finance_categories_live_name: { name: 'error_finance_category_exists' }
};

// Uniqueness rules live in the database; their violations become field errors here.
export async function inTransaction<T>(work: (tx: Tx) => Promise<T>, conn = db) {
	try {
		return await conn.transaction(work);
	} catch (error) {
		const cause = error instanceof Error ? error.cause : undefined;
		if (
			cause instanceof postgres.PostgresError &&
			cause.code === '23505' &&
			cause.constraint_name &&
			cause.constraint_name in uniqueFieldErrors
		) {
			throw new ValidationError(uniqueFieldErrors[cause.constraint_name]);
		}
		throw error;
	}
}
