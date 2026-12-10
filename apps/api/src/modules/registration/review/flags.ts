export type PersonFlag =
	| {
			type: 'identity_match';
			personId: string;
			fullName: string;
			memberId: string;
			householdId: string;
	  }
	| { type: 'duplicate_identity' }
	| { type: 'other_branch'; branchName: string }
	| { type: 'email_in_use' }
	| { type: 'head_conflict' }
	| { type: 'no_identity' };

type Match = { householdId: string; branchId: string };

export type ApprovalInput = {
	branchId: string;
	targetHouseholdId: string | null;
	people: { householdRelation: string; matches: Match[] }[];
	householdsWithHead: Set<string>;
};

export type Approval = {
	approvable: boolean;
	householdId: string | null;
	reason?: 'matches_split' | 'other_branch' | 'head_conflict';
};

// Identity numbers are unique, so a match is the same person: approval may only add the
// unmatched people to the one household every match already lives in.
export function decideApproval(input: ApprovalInput): Approval {
	const matches = input.people.flatMap((person) => person.matches);
	if (matches.some((match) => match.branchId !== input.branchId))
		return { approvable: false, householdId: null, reason: 'other_branch' };
	const households = new Set(matches.map((match) => match.householdId));
	if (input.targetHouseholdId) households.add(input.targetHouseholdId);
	if (households.size > 1) return { approvable: false, householdId: null, reason: 'matches_split' };
	const [householdId = null] = households;
	const newHead = input.people.some((p) => !p.matches.length && p.householdRelation === 'head');
	if (householdId && newHead && input.householdsWithHead.has(householdId))
		return { approvable: false, householdId, reason: 'head_conflict' };
	return { approvable: true, householdId };
}
