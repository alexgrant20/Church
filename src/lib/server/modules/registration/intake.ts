import { randomUUID } from 'node:crypto';
import { config } from '$lib/server/config';
import { encryptNik, keyedHash } from '$lib/server/crypto';
import { ValidationError } from '$lib/server/errors';
import { registrationSchema, type RegistrationInput } from '$lib/registration/schema';
import type { Locale } from '$lib/paraglide/runtime';
import { generateSessionToken } from '$lib/server/modules/auth/token';
import { deliverOutbox } from '$lib/server/modules/messaging/outbox';
import { countHit } from '$lib/server/modules/throttle/service';
import * as repo from './repository';

const WINDOW_MS = 60 * 60_000;
const MAX_PER_DEVICE = 5;
const MAX_PER_IP = 50;

export type Meta = { ip: string; deviceId: string; locale: Locale };
export type Member = Awaited<ReturnType<typeof repo.findMatchingMembers>>[number];
type Person = RegistrationInput['people'][number];
export type StoredPerson = Omit<Person, 'nik'> & { nikEncrypted?: string; nikHash?: string };

export async function enforceThrottle({ ip, deviceId }: Meta) {
	const now = new Date();
	const [device, byIp] = await Promise.all([
		countHit(`device:${deviceId}`, WINDOW_MS, now),
		countHit(`ip:${ip}`, WINDOW_MS, now)
	]);
	if (device > MAX_PER_DEVICE || byIp > MAX_PER_IP) {
		throw new ValidationError('error_too_many_submissions');
	}
}

export function parseRegistration(input: unknown): RegistrationInput {
	const parsed = registrationSchema.safeParse(input);
	if (!parsed.success) throw new ValidationError('error_invalid_registration', parsed.error.issues);
	return parsed.data;
}

// A NIK that was not retyped on the fix page keeps the one stored for the person with the same
// key. Matching by position would hand a removed person's NIK to whoever moved into their place.
export function storablePayload(input: RegistrationInput, previous: StoredPerson[] = []) {
	const byKey = new Map(previous.flatMap((p) => (p.key ? [[p.key, p] as const] : [])));
	const used = new Set<string>();
	const stored = input.people.map(({ nik, key, ...rest }): StoredPerson => {
		const unique = key && !used.has(key) ? key : undefined;
		const base = { ...rest, key: unique ?? randomUUID() };
		used.add(base.key);
		if (nik)
			return { ...base, nikEncrypted: encryptNik(nik).toString('base64'), nikHash: keyedHash(nik) };
		const kept = unique ? byKey.get(unique) : undefined;
		return kept?.nikHash
			? { ...base, nikEncrypted: kept.nikEncrypted, nikHash: kept.nikHash }
			: base;
	});
	return { ...input, people: stored };
}

// Where each previously stored person sits now; undefined when they were removed.
export function movesOf(previous: StoredPerson[], next: StoredPerson[]) {
	return (oldIndex: number): number | undefined => {
		const key = previous[oldIndex]?.key;
		const found = key ? next.findIndex((p) => p.key === key) : -1;
		return found === -1 ? undefined : found;
	};
}

export const nikHashesOf = (payload: { people: StoredPerson[] }) =>
	payload.people.map((p) => p.nikHash);

export function findMembersFor(data: RegistrationInput, nikHashes: (string | undefined)[]) {
	return repo.findMatchingMembers({
		nikHashes: nikHashes.flatMap((h) => (h ? [h] : [])),
		emails: data.people.flatMap((p) => (p.email ? [p.email] : [])),
		phones: data.people.flatMap((p) => (p.phone ? [p.phone] : []))
	});
}

// A person matches a member by NIK first, then email, then phone.
function matchFor(person: Person, nikHash: string | undefined, members: Member[]) {
	return (
		(nikHash ? members.find((m) => m.nikHash === nikHash) : undefined) ??
		members.find((m) => person.email && m.email?.toLowerCase() === person.email) ??
		members.find((m) => person.phone && m.phone === person.phone)
	);
}

export function planConsents(
	data: RegistrationInput,
	members: Member[],
	nikHashes: (string | undefined)[]
) {
	return data.people.flatMap((p, personIndex) => {
		const member = matchFor(p, nikHashes[personIndex], members);
		if (!member) return [];
		const token = member.activatedAt ? generateSessionToken() : null;
		return [{ personIndex, member, token }];
	});
}

export function consentMessage(member: Member, registrantName: string, token: string) {
	const channel = member.phone ? ('whatsapp' as const) : ('email' as const);
	return {
		channel,
		to: (channel === 'whatsapp' ? member.phone : member.email)!.toLowerCase(),
		template: 'consent_request' as const,
		locale: member.locale as Locale,
		params: { registrantName, consentUrl: `${config.ORIGIN}/consent/${token}` }
	};
}

// Not awaited: reply timing must not reveal whether anyone matched.
export function deliverLater(ids: string[]) {
	if (!ids.length) return;
	deliverOutbox(ids).catch((err) => console.error('consent delivery failed', (err as Error)?.name));
}
