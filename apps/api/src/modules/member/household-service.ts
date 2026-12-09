import { ageOn, isBaby, maskIdentity, personParams } from '@grii/shared';
import type { Tx } from '../../db/client';
import { NotFoundError } from '../../errors';
import { peopleWithPhotos, personPhotoUrl } from '../attachment/service';
import type { Actor } from '../scope/actor';
import { canEditPerson, todayIn } from './access';
import { findMyHousehold } from './repository';

type Member = Awaited<ReturnType<typeof findMyHousehold>>[number];

// The household as the actor sees it: each person with canEdit and a masked number.
export async function loadMyHousehold(actor: Actor, tx?: Tx) {
	const rows = await findMyHousehold(actor.personId, tx);
	const self = rows.find((row) => row.id === actor.personId);
	if (!self) throw new NotFoundError();
	const today = todayIn(self.timezone);
	const editor = { personId: self.id, birthDate: self.birthDate, householdId: self.householdId };
	const people = rows.map((row) => ({
		...row,
		identityNumber: undefined,
		timezone: undefined,
		identityMasked: masked(row),
		missingIdentity: !row.identityNumber && !isBaby(row.birthDate, today),
		canEdit: canEditPerson(editor, row, today)
	}));
	return { self, today, people, stored: rows };
}

function masked({ identityType, identityNumber }: Member) {
	return identityType && identityNumber ? maskIdentity(identityType, identityNumber) : null;
}

// Adding a person sends the reply to the adult's own email.
export const canAddPeople = (self: Member, today: string) =>
	ageOn(self.birthDate, today) >= 17 && !!self.email;

export async function getMyHousehold(actor: Actor) {
	const { self, today, people } = await loadMyHousehold(actor);
	const photos = await peopleWithPhotos(people.map(({ id }) => id));
	return {
		householdId: self.householdId,
		canAdd: canAddPeople(self, today),
		people: people.map((p) => ({
			id: p.id,
			memberId: p.memberId,
			fullName: p.fullName,
			nickname: p.nickname,
			birthDate: p.birthDate,
			householdRelation: p.householdRelation,
			identityMasked: p.identityMasked,
			missingIdentity: p.missingIdentity,
			canEdit: p.canEdit,
			photoUrl: photos.has(p.id) ? personPhotoUrl(p.id) : null
		}))
	};
}

export async function getMyPerson(actor: Actor, id: string) {
	personParams.parse({ id });
	const { people } = await loadMyHousehold(actor);
	const person = people.find((p) => p.id === id);
	if (!person) throw new NotFoundError();
	const photos = await peopleWithPhotos([id]);
	return { ...person, photoUrl: photos.has(id) ? personPhotoUrl(id) : null };
}
