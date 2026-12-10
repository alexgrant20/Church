import type { CheckInPerson } from '@grii/shared';

export function checkInPersonView({
	personId,
	fullName,
	nickname,
	memberId,
	homeBranchName,
	householdId,
	householdName,
	householdSize,
	age,
	checkedIn
}: CheckInPerson): CheckInPerson {
	return {
		personId,
		fullName,
		nickname,
		memberId,
		homeBranchName,
		householdId,
		householdName,
		householdSize,
		age,
		checkedIn
	};
}
