import {
	pendingCountQuery,
	personParams,
	registrationListQuery,
	type StoredRegistrationPerson
} from '@grii/shared';
import type { Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { countLoginRequests } from '../../login-request/service';
import type { Actor } from '../../scope/actor';
import { decideApproval, isSamePerson, type PersonFlag } from './flags';
import {
	countPendingRegistrations,
	findByIdentity,
	findHouseholdsWithHead,
	findRegistration,
	findTakenEmails,
	pendingPage
} from './repository';

type Registration = NonNullable<Awaited<ReturnType<typeof findRegistration>>>;
type Stored = Awaited<ReturnType<typeof findByIdentity>>[number];
type ReviewedPerson = {
	submitted: StoredRegistrationPerson;
	match: Stored | undefined;
	emailTaken: boolean;
	duplicate: boolean;
};

export function listRegistrations(actor: Actor, query: unknown) {
	return pendingPage(actor, registrationListQuery.parse(query));
}

export async function countPending(actor: Actor, query: unknown) {
	const { branchId } = pendingCountQuery.parse(query);
	const [registrations, loginRequests] = await Promise.all([
		countPendingRegistrations(actor, branchId),
		countLoginRequests(actor, branchId)
	]);
	return { registrations, loginRequests };
}

function duplicatesIn(keys: (string | null)[]) {
	const seen = new Set<string>();
	return keys.map((key) => {
		if (!key) return false;
		const duplicate = seen.has(key);
		seen.add(key);
		return duplicate;
	});
}

function personFlags(
	{ submitted, match, emailTaken, duplicate }: ReviewedPerson,
	branchId: string,
	headConflict: boolean
) {
	const flags: PersonFlag[] = [];
	if (match && match.homeBranchId === branchId) {
		const { id: personId, fullName, memberId, householdId } = match.person;
		flags.push({ type: 'identity_match', personId, fullName, memberId, householdId });
		if (!isSamePerson(submitted, match.person)) flags.push({ type: 'identity_mismatch' });
	} else if (match) flags.push({ type: 'other_branch', branchName: match.branchName });
	if (emailTaken) flags.push({ type: 'email_in_use' });
	if (headConflict) flags.push({ type: 'head_conflict' });
	if (duplicate) flags.push({ type: 'duplicate_identity' });
	if (!submitted.identity) flags.push({ type: 'no_identity' });
	return flags;
}

async function matchPeople(people: StoredRegistrationPerson[], tx?: Tx): Promise<ReviewedPerson[]> {
	const identities = people.flatMap(({ identity }) => (identity ? [identity] : []));
	const stored = new Map(
		(await findByIdentity(identities, tx)).map((row) => [
			`${row.person.identityType}:${row.identityHash?.toString('hex')}`,
			row
		])
	);
	const taken = await findTakenEmails(
		people.flatMap(({ email }) => (email ? [email] : [])),
		tx
	);
	const keys = people.map(({ identity }) =>
		identity ? `${identity.type}:${identity.hash}` : null
	);
	const duplicates = duplicatesIn(keys);
	return people.map((submitted, i) => {
		const match = stored.get(keys[i] ?? '');
		const emailTaken =
			!!submitted.email && taken.has(submitted.email) && match?.person.email !== submitted.email;
		return { submitted, match, emailTaken, duplicate: duplicates[i] };
	});
}

export async function evaluateRegistration(registration: Registration, tx?: Tx) {
	const people = await matchPeople(registration.payload.people, tx);
	const candidates = people.flatMap(({ match }) => (match ? [match.person.householdId] : []));
	if (registration.targetHouseholdId) candidates.push(registration.targetHouseholdId);
	const householdsWithHead = await findHouseholdsWithHead(candidates, tx);
	const approval = decideApproval({
		branchId: registration.branchId,
		targetHouseholdId: registration.targetHouseholdId,
		people: people.map(({ submitted, match }) => ({
			householdRelation: submitted.householdRelation,
			matches: match
				? [
						{
							householdId: match.person.householdId,
							branchId: match.homeBranchId,
							samePerson: isSamePerson(submitted, match.person)
						}
					]
				: []
		})),
		householdsWithHead
	});
	const target = approval.householdId;
	return {
		...approval,
		approvable: approval.approvable && !people.some(({ duplicate }) => duplicate),
		people: people.map((person) => {
			const headConflict =
				!person.match &&
				person.submitted.householdRelation === 'head' &&
				!!target &&
				householdsWithHead.has(target);
			return { ...person, flags: personFlags(person, registration.branchId, headConflict) };
		})
	};
}

function maskSubmitted({ identity, ...fields }: StoredRegistrationPerson) {
	return {
		...fields,
		identityType: identity?.type ?? null,
		identityMasked: identity?.masked ?? null
	};
}

export async function getRegistration(actor: Actor, id: string) {
	personParams.parse({ id });
	const registration = await findRegistration(actor, id);
	if (!registration) throw new NotFoundError();
	const { people, ...approval } = await evaluateRegistration(registration);
	return {
		...registration,
		payload: undefined,
		...approval,
		people: people.map(({ submitted, match, flags }) => ({
			submitted: maskSubmitted(submitted),
			flags,
			// Only same-branch matches are shown side by side; another branch shows its name only.
			stored: match?.homeBranchId === registration.branchId ? match.person : undefined
		}))
	};
}
