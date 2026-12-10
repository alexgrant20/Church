import { randomInt } from 'node:crypto';
import postgres from 'postgres';

const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const makeTicketCode = () =>
	Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('');

export async function withTicketCode<T>(work: (code: string) => Promise<T>) {
	try {
		return await work(makeTicketCode());
	} catch (error) {
		const cause = error instanceof Error ? error.cause : undefined;
		if (
			!(cause instanceof postgres.PostgresError) ||
			cause.constraint_name !== 'bookings_ticket_code_live'
		)
			throw error;
		return work(makeTicketCode());
	}
}
