import {
	maskIdentity,
	personParams,
	registrationListQuery,
	type RegistrationPerson
} from '@grii/shared';
import type { Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { decideApproval, type PersonFlag } from './flags';
import {
	findByIdentity,
	findHouseholdsWithHead,
	findRegistration,
	findTakenEmails,
	pendingPage
} from './repository';

type Registration = NonNullable<Awaited<ReturnType<typeof findRegistration>>>;
type Stored = Awaited<ReturnType<typeof findByIdentity>>[number];

export function listRegistrations(actor: Actor, query: unknown) {
	return pendingPage(actor, registrationListQuery.parse(query));
}

const identityKey = (p: { identityType?: string | null; identityNumber?: string | null }) =>
	p.identityNumber ? `${p.identityType}:${p.identityNumber}` : '';

function personFlags(
	person: RegistrationPerson,
	match: Stored | undefined,
	branchId: string,
	emailTaken: boolean,
	headConflict: boolean
) {
	const flags: PersonFlag[] = [];
	if (match && match.homeBranchId === branchId) {
		const { id: personId, fullName, memberId, householdId } = match;
		flags.push({ type: 'match', personId, fullName, memberId, householdId });
	} else if (match) flags.push({ type: 'other_branch', branchName: match.branchName });
	if (emailTaken) flags.push({ type: 'email_in_use' });
	if (headConflict) flags.push({ type: 'head_conflict' });
	if (!person.identityNumber) flags.push({ type: 'no_identity' });
	return flags;
}

// Three queries per Registration: identity matches, taken emails, households that have a head.
export async function evaluateRegistration(registration: Registration, tx?: Tx) {
	const people = (registration.payload as { people: RegistrationPerson[] }).people;
	const pairs = people.flatMap((p) =>
		p.identityType && p.identityNumber
			? [{ identityType: p.identityType, identityNumber: p.identityNumber }]
			: []
	);
	const stored = new Map((await findByIdentity(pairs, tx)).map((row) => [identityKey(row), row]));
	const matches = people.map((person) => stored.get(identityKey(person)));
	const taken = await findTakenEmails(
		people.flatMap((p) => (p.email ? [p.email] : [])),
		tx
	);
	const candidates = matches.flatMap((m) => (m ? [m.householdId] : []));
	if (registration.targetHouseholdId) candidates.push(registration.targetHouseholdId);
	const householdsWithHead = await findHouseholdsWithHead(candidates, tx);
	const approval = decideApproval({
		branchId: registration.branchId,
		targetHouseholdId: registration.targetHouseholdId,
		people: people.map((person, i) => ({
			householdRelation: person.householdRelation,
			matches: matches[i]
				? [{ householdId: matches[i].householdId, branchId: matches[i].homeBranchId }]
				: []
		})),
		householdsWithHead
	});
	const target = approval.householdId;
	return {
		...approval,
		people: people.map((person, i) => {
			const match = matches[i];
			const emailTaken = !!person.email && taken.has(person.email) && match?.email !== person.email;
			const headConflict =
				!match && person.householdRelation === 'head' && !!target && householdsWithHead.has(target);
			const flags = personFlags(person, match, registration.branchId, emailTaken, headConflict);
			return { submitted: person, match, flags, emailTaken };
		})
	};
}

function maskStored(match: Stored) {
	const { identityType, identityNumber } = match;
	const masked = identityType && identityNumber ? maskIdentity(identityType, identityNumber) : null;
	return { ...match, identityNumber: masked, homeBranchId: undefined, branchName: undefined };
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
			submitted,
			flags,
			// Only same-branch matches are shown side by side; another branch shows its name only.
			stored: match && match.homeBranchId === registration.branchId ? maskStored(match) : undefined
		}))
	};
}
