import { sql, type SQL } from 'drizzle-orm';
import type {
	BookingChannel,
	BookingInput,
	BookingStatus,
	CounterBookingInput,
	Locale
} from '@grii/shared';
import type { Tx } from '../../../db/client';
import { recordAudit } from '../../audit/record';
import type { Notification } from '../../notification/kinds';
import type { OutboxMessage } from '../../outbox/repository';
import type { Pricing } from './repository';

export type NewBooking = {
	id: string;
	sessionId: string;
	personId?: string;
	channel?: BookingChannel;
	createdByPersonId?: string;
	status: BookingStatus;
	holdUntil: Date | null;
	guest?: BookingInput['guest'] | CounterBookingInput['guest'];
	guestIpHash?: Buffer | null;
	accessTokenHash?: Buffer;
	ticketCode: string;
	input: Pick<BookingInput, 'people' | 'answers'>;
	price: Pricing;
	mail?: OutboxMessage;
	notification?: Notification & { personId: string };
	locale: Locale;
	audit: { created: object; moved: object };
};

function lineData(input: NewBooking['input'], price: Pricing) {
	return price.lines.map((line) => {
		const person = input.people[line.index];
		return {
			person_id: person.personId,
			name: person.personId ? null : person.name,
			birth_date: person.personId ? null : person.birthDate,
			ticket_type_id: line.ticketTypeId,
			price: line.price,
			add_ons: line.addOns.map(({ addOnId, choice, price }) => ({
				add_on_id: addOnId,
				choice,
				price
			})),
			answers: person.answers.map(({ questionId, value }) => ({ question_id: questionId, value }))
		};
	});
}

function bookingData(booking: NewBooking) {
	const {
		id,
		sessionId,
		personId,
		guest,
		holdUntil,
		status,
		ticketCode,
		guestIpHash,
		accessTokenHash,
		input,
		price
	} = booking;
	return {
		id,
		session_id: sessionId,
		booker_person_id: personId,
		guest_name: guest?.name,
		guest_email: guest?.email,
		guest_phone: guest?.phone,
		guest_address: guest?.address,
		guest_ip_hash: guestIpHash?.toString('hex'),
		access_token_hash: accessTokenHash?.toString('hex'),
		ticket_code: ticketCode,
		status,
		total: price.total,
		hold_until: holdUntil?.toISOString(),
		lines: lineData(input, price),
		answers: input.answers.map(({ questionId, value }) => ({ question_id: questionId, value }))
	};
}

function insertBookingRow(eventId: string, booking: NewBooking) {
	// PostgreSQL matches JSON keys to record columns directly, bypassing Drizzle's name mapping.
	const data = JSON.stringify(bookingData(booking));
	return sql`input as materialized (
		select * from jsonb_to_record(${data}::jsonb) as b(id uuid, session_id uuid, booker_person_id uuid,
			guest_name text, guest_email text, guest_phone text, guest_address text, guest_ip_hash text,
			access_token_hash text, ticket_code char(8), status booking_status, total bigint,
			hold_until timestamptz, lines jsonb, answers jsonb)
	), booked as (
		insert into bookings (id, event_id, session_id, booker_person_id, guest_name, guest_email, guest_phone,
			guest_address, consent_at, guest_ip_hash, access_token_hash, channel, locale, created_by_person_id, status, total, ticket_code,
			hold_until, created_at, updated_at)
		select id, ${eventId}, session_id, booker_person_id, guest_name, guest_email, guest_phone, guest_address,
			case when guest_email is not null and ${booking.channel !== 'counter'} then statement_timestamp() else null end, decode(guest_ip_hash, 'hex'),
			decode(access_token_hash, 'hex'), ${booking.channel ?? 'online'}, ${booking.locale}, ${booking.createdByPersonId ?? null}, status, total, ticket_code, hold_until,
			statement_timestamp(), statement_timestamp()
		from input returning id
	)`;
}

function insertAttendees(eventId: string, uniquePeople: boolean) {
	return sql`lines as materialized (
		select uuidv7() as id, booked.id as booking_id, fields.*
		from booked join input using (id) cross join lateral jsonb_to_recordset(input.lines)
			as fields(person_id uuid, name text, birth_date date, ticket_type_id uuid, price bigint, add_ons jsonb, answers jsonb)
	), attendees as (
		insert into booking_people (id, booking_id, event_id, person_id, name, birth_date, ticket_type_id, price, unique_person)
		select id, booking_id, ${eventId}, person_id, name, birth_date, ticket_type_id, price, ${uniquePeople}
		from lines returning id
	)`;
}

const insertAddOns = sql`extras as (
		insert into booking_add_ons (booking_person_id, add_on_id, choice, price)
		select attendees.id, extra.add_on_id, extra.choice, extra.price
		from attendees join lines using (id)
		cross join lateral jsonb_to_recordset(lines.add_ons) as extra(add_on_id uuid, choice text, price bigint)
	)`;

const insertAnswers = sql`answers as (
		insert into booking_answers (booking_id, booking_person_id, question_id, value)
		select booked.id, null::uuid, answer.question_id, answer.value from booked join input using (id)
		cross join lateral jsonb_to_recordset(input.answers) as answer(question_id uuid, value text)
		union all
		select lines.booking_id, attendees.id, answer.question_id, answer.value from attendees join lines using (id)
		cross join lateral jsonb_to_recordset(lines.answers) as answer(question_id uuid, value text)
	)`;

function bookingDetails(input: NewBooking['input']) {
	return [
		...(input.people.some(({ addOns }) => addOns.length) ? [insertAddOns] : []),
		...(input.answers.length || input.people.some(({ answers }) => answers.length)
			? [insertAnswers]
			: [])
	];
}

export async function insertBooking(
	tx: Tx,
	eventId: string,
	branchId: string,
	uniquePeople: boolean,
	booking: NewBooking,
	updates: SQL[]
) {
	const changes = [
		insertBookingRow(eventId, booking),
		insertAttendees(eventId, uniquePeople),
		...bookingDetails(booking.input),
		...updates.map((query, index) => sql`${sql.identifier('counter_' + index)} as (${query})`)
	];
	const { id, personId, status, mail, notification, audit } = booking;
	if (mail)
		changes.push(sql`mail as (
		insert into email_outbox (to_email, subject, body) values (${mail.toEmail}, ${mail.subject}, ${mail.body})
	)`);
	if (notification)
		changes.push(sql`notification as (
		insert into notifications (person_id, kind, data)
		values (${notification.personId}, ${notification.kind}, ${JSON.stringify(notification.data)}::jsonb)
	)`);
	const ref = {
		actorPersonId: booking.createdByPersonId ?? personId ?? null,
		branchId,
		entityId: id,
		entityType: 'booking'
	};
	await recordAudit(
		tx,
		[
			{ ...ref, action: 'booking.created', diff: audit.created },
			{ ...ref, action: 'booking.' + status, diff: audit.moved }
		],
		changes
	);
}
