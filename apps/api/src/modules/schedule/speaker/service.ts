import { z } from 'zod';
import { inTransaction, type Tx } from '../../../db/client';
import { ConflictError, NotFoundError, SpeakerBusyError, ValidationError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { isBranchAdminOrSuper } from '../../scope/scope';
import {
	findClash,
	hasStaffRole,
	lockBooking,
	matchingSpeakers,
	speakerRoles,
	type Booking
} from './repository';

export const speakerQuery = z.object({
	q: z
		.string('error_invalid')
		.trim()
		.max(255, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid')
		.default(''),
	cursor: z.uuid('error_invalid').optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});

export async function searchSpeakers(actor: Actor, input: unknown) {
	if (!isBranchAdminOrSuper(actor)) throw new NotFoundError();
	const { q, cursor, limit } = speakerQuery.parse(input);
	const matches = await matchingSpeakers(q, limit, cursor);
	const people = matches.slice(0, limit);
	const roles = people.length ? await speakerRoles(people.map(({ personId }) => personId)) : [];
	const byPerson = Map.groupBy(roles, ({ personId }) => personId);
	return {
		nextCursor: matches.length > limit ? people.at(-1)!.personId : null,
		items: people.map((person) => ({
			...person,
			roles: (byPerson.get(person.personId) ?? []).map(({ role, branchName }) => ({
				role,
				branchName
			}))
		}))
	};
}

export async function assertSpeakerFree(
	tx: Tx,
	personId: string,
	startsAt: Date,
	endsAt: Date,
	exceptServiceId?: string
) {
	const clash = await findClash({ personId, startsAt, endsAt, exceptServiceId }, tx);
	if (clash) throw new SpeakerBusyError(clash);
}

class BookingRace extends Error {
	constructor(
		readonly booking: Booking,
		cause: unknown
	) {
		super('Concurrent speaker booking', { cause });
	}
}

export async function writeBooking<T>(
	tx: Tx,
	booking: Booking | undefined,
	checkRole: boolean,
	write: () => Promise<T>
) {
	if (!booking) return write();
	const { personId, startsAt, endsAt, exceptServiceId } = booking;
	await lockBooking(tx, personId);
	if (checkRole && !(await hasStaffRole(tx, personId))) {
		throw new ValidationError({ speakerPersonId: 'error_invalid' });
	}
	await assertSpeakerFree(tx, personId, startsAt, endsAt, exceptServiceId);
	try {
		return await write();
	} catch (error) {
		const cause = error instanceof Error ? error.cause : undefined;
		if (
			typeof cause === 'object' &&
			cause &&
			'code' in cause &&
			cause.code === '23P01' &&
			'constraint_name' in cause &&
			cause.constraint_name === 'services_speaker_no_overlap'
		) {
			throw new BookingRace(booking, error);
		}
		throw error;
	}
}

export async function inBookingTransaction<T>(work: (tx: Tx) => Promise<T>) {
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			return await inTransaction(work);
		} catch (error) {
			if (!(error instanceof BookingRace)) throw error;
			const clash = await findClash(error.booking);
			if (clash) throw new SpeakerBusyError(clash);
			// A winning booking may have moved or been removed before the clash lookup.
		}
	}
	throw new ConflictError('error_speaker_busy');
}
