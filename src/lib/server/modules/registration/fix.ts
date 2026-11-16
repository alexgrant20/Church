import { db, type Transaction } from '$lib/server/db/client';
import { decryptNik, maskNik } from '$lib/server/crypto';
import { NotFoundError } from '$lib/server/errors';
import type { RegistrationInput } from '$lib/registration/schema';
import { recordAudits } from '$lib/server/modules/audit/service';
import { hashSessionToken } from '$lib/server/modules/auth/token';
import { cityNames } from '$lib/server/modules/location/service';
import { enqueueMessages } from '$lib/server/modules/messaging/outbox';
import * as repo from './fix-repository';
import { insertConsents } from './repository';
import {
	consentMessage,
	deliverLater,
	enforceThrottle,
	findMembersFor,
	movesOf,
	nikHashesOf,
	parseRegistration,
	planConsents,
	storablePayload,
	type Member,
	type Meta,
	type StoredPerson
} from './intake';

type StoredPayload = Omit<RegistrationInput, 'people'> & { people: StoredPerson[] };

export async function loadFix(token: string) {
	const reg = await repo.findByFixToken(hashSessionToken(token));
	if (!reg) throw new NotFoundError('RegistrationFix', 'unknown');
	const payload = reg.payload as StoredPayload;
	// The stored NIK never goes back to the browser; only its masked form does.
	const people = payload.people.map((p) => {
		const rest: Partial<StoredPerson> = { ...p };
		delete rest.nikEncrypted;
		delete rest.nikHash;
		return rest;
	});
	// Keyed, not positional: removing a person on the form must not shift whose NIK shows.
	const nikMasked = Object.fromEntries(
		payload.people.flatMap((p) =>
			p.key && p.nikEncrypted
				? [[p.key, maskNik(decryptNik(Buffer.from(p.nikEncrypted, 'base64')))]]
				: []
		)
	) as Record<string, string>;
	const cityIds = payload.people.flatMap((p) => [p.birthCityId, p.address.cityId]);
	return {
		reason: reg.fixReason ?? '',
		branchName: reg.branchName,
		input: { ...payload, people } as RegistrationInput,
		nikMasked,
		// The form shows city names; the payload holds only their ids.
		cityNames: await cityNames(cityIds)
	};
}

type Planned = ReturnType<typeof planConsents>[number];

// A match that is still the same member keeps its decision; anything else is replaced.
// A consent staff asked for by hand is not derived from the form, so it stays unless its person was removed.
// Consents follow their person to the person's new position.
async function reconcileConsents(
	tx: Transaction,
	registrationId: string,
	planned: Planned[],
	moved: (oldIndex: number) => number | undefined
) {
	const existing = (await repo.lockLiveConsents(tx, registrationId)).map((c) => ({
		...c,
		at: moved(c.personIndex)
	}));
	const live = existing.filter((c) => c.at !== undefined);
	const byStaff = live.filter((c) => c.requestedByStaff);
	const staffKept = new Set(byStaff.map((c) => c.at));
	const automatic = live.filter((c) => !c.requestedByStaff);
	const wanted = planned.filter((p) => !staffKept.has(p.personIndex));
	const same = (c: (typeof live)[number], p: Planned) =>
		c.at === p.personIndex && c.matchedPersonId === p.member.id;
	const dropped = [
		...existing.filter((c) => c.at === undefined),
		...automatic.filter((c) => !wanted.some((p) => same(c, p)))
	];
	const added = wanted.filter((p) => !automatic.some((c) => same(c, p)));
	await repo.softDeleteConsents(
		tx,
		dropped.map((c) => c.id),
		new Date()
	);
	await repo.moveConsents(
		tx,
		registrationId,
		live.filter((c) => !dropped.includes(c) && c.at !== c.personIndex).map((c) => [c.id, c.at!])
	);
	await insertConsents(
		tx,
		added.map((p) => ({
			registrationId,
			personIndex: p.personIndex,
			matchedPersonId: p.member.id,
			tokenHash: p.token ? hashSessionToken(p.token) : null
		}))
	);
	return { dropped, added };
}

async function storeFix(
	tokenHash: string,
	data: RegistrationInput,
	meta: Meta,
	payload: StoredPayload,
	members: Member[],
	moved: (oldIndex: number) => number | undefined
): Promise<string[]> {
	return db.transaction(async (tx) => {
		const reg = await repo.claimFix(tx, tokenHash, {
			status: 'pending',
			fixTokenHash: null,
			fixReason: null,
			payload,
			locale: meta.locale,
			contactEmail: data.people[0].email ?? null,
			contactPhone: data.people[0].phone ?? null,
			submittedAt: new Date()
		});
		if (!reg) throw new NotFoundError('RegistrationFix', 'unknown');
		const planned = planConsents(data, members, nikHashesOf(payload));
		const { dropped, added } = await reconcileConsents(tx, reg.id, planned, moved);
		const name = data.people[0].fullName;
		const ids = await enqueueMessages(
			tx,
			added.flatMap((p) => (p.token ? [consentMessage(p.member, name, p.token)] : []))
		);
		const base = { entityType: 'registration', entityId: reg.id, branchId: reg.branchId };
		await recordAudits(tx, [
			{
				...base,
				action: 'registration.resubmitted',
				diff: { status: { before: 'needs_fix', after: 'pending' } }
			},
			...dropped.map((c) => ({
				...base,
				action: 'registration.consent_removed',
				diff: {
					consent: { personIndex: c.personIndex, matchedPersonId: { before: c.matchedPersonId } }
				}
			}))
		]);
		return ids;
	});
}

export async function resubmitFix(token: string, input: unknown, meta: Meta): Promise<void> {
	const tokenHash = hashSessionToken(token);
	const reg = await repo.findByFixToken(tokenHash);
	if (!reg) throw new NotFoundError('RegistrationFix', 'unknown');
	await enforceThrottle(meta);
	const data = parseRegistration(input);
	const previous = (reg.payload as StoredPayload).people;
	const payload = storablePayload(data, previous);
	const members = await findMembersFor(data, nikHashesOf(payload));
	const moved = movesOf(previous, payload.people);
	deliverLater(await storeFix(tokenHash, data, meta, payload, members, moved));
}
