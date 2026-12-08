import { personInput } from '@grii/shared';
import { ForbiddenError } from '../../errors';
import { submitAddition } from '../registration/submit/service';
import type { Actor } from '../scope/actor';
import { ageOn } from './access';
import { loadMyHousehold } from './household-service';

export async function requestAddition(actor: Actor, input: unknown) {
	const person = personInput.parse(input);
	const { self, today } = await loadMyHousehold(actor);
	if (ageOn(self.birthDate, today) < 17 || !self.email) throw new ForbiddenError();
	await submitAddition({
		actorPersonId: actor.personId,
		branchId: self.homeBranchId,
		householdId: self.householdId,
		contactEmail: self.email,
		person
	});
}
