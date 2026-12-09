import { ageOn, isBaby, maskIdentity, personParams } from '@grii/shared';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { NotFoundError } from '../../errors';
import { peopleWithPhotos, personPhotoUrl } from '../attachment/service';
import type { Actor } from '../scope/actor';
import { canEditPerson, todayIn } from './access';
import { findMyHousehold, findMyHouseholdPage } from './repository';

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
		missingIdentity: missingIdentity(row, today),
		canEdit: canEditPerson(editor, row, today)
	}));
	return { self, today, people, stored: rows };
}

function missingIdentity(row: Pick<Member, 'identityNumber' | 'birthDate'>, today: string) {
	return !row.identityNumber && !isBaby(row.birthDate, today);
}

function masked({ identityType, identityNumber }: Pick<Member, 'identityType' | 'identityNumber'>) {
	return identityType && identityNumber ? maskIdentity(identityType, identityNumber) : null;
}

// Adding a person sends the reply to the adult's own email.
export const canAddPeople = (self: Pick<Member, 'birthDate' | 'email'>, today: string) =>
	ageOn(self.birthDate, today) >= 17 && !!self.email;

const householdQuery = z.object({
	cursor: z
		.string('error_invalid')
		.transform((value) => value.split('/'))
		.pipe(z.tuple([z.iso.date('error_invalid'), z.uuid('error_invalid')], 'error_invalid'))
		.optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});

export async function getMyHousehold(actor: Actor, query: unknown = {}) {
	const { cursor, limit } = householdQuery.parse(query);
	const rows = await findMyHouseholdPage(actor.personId, limit + 1, cursor);
	if (!rows.length) throw new NotFoundError();
	const { editor, timezone } = rows[0];
	const today = todayIn(timezone);
	const page = rows.slice(0, limit).flatMap(({ person }) => (person ? [person] : []));
	const last = page.at(-1);
	const photos = await peopleWithPhotos([editor.personId, ...page.map(({ id }) => id)]);
	const photoUrl = (id: string) => (photos.has(id) ? personPhotoUrl(id) : null);
	return {
		householdId: editor.householdId,
		profile: {
			id: editor.personId,
			fullName: editor.fullName,
			photoUrl: photoUrl(editor.personId)
		},
		canAdd: canAddPeople(editor, today),
		people: page.map(({ householdId, identityType, identityNumber, ...person }) => ({
			...person,
			identityMasked: masked({ identityType, identityNumber }),
			missingIdentity: missingIdentity({ identityNumber, birthDate: person.birthDate }, today),
			canEdit: canEditPerson(
				editor,
				{ id: person.id, birthDate: person.birthDate, householdId },
				today
			),
			photoUrl: photoUrl(person.id)
		})),
		nextCursor: rows.length > limit && last ? last.birthDate + '/' + last.id : null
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
