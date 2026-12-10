import type { Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { memberHousehold } from './repository';

export async function verifyHousehold(
	tx: Tx,
	actor: Actor,
	serviceId: string,
	personIds: string[]
) {
	const household = await memberHousehold(actor.personId, serviceId, tx);
	const allowed = new Set(household.map(({ personId }) => personId));
	if (!allowed.size || personIds.some((id) => !allowed.has(id))) throw new NotFoundError();
	return [...allowed];
}
