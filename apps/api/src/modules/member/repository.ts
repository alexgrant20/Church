import type { PersonInput } from '@grii/shared';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, type Tx } from '../../db/client';
import { branches, cities, households, people, provinces } from '../../db/schema';

const me = alias(people, 'me');

export async function updateMemberFields(
	tx: Tx,
	target: { id: string; householdId: string },
	version: Date,
	fields: Partial<PersonInput>
) {
	const [row] = await tx
		.update(people)
		.set(fields)
		.where(
			and(
				eq(people.id, target.id),
				eq(people.householdId, target.householdId),
				isNull(people.deletedAt),
				eq(people.updatedAt, version)
			)
		)
		.returning({ id: people.id });
	return row;
}

// One query: the actor's live household, every live member, and the branch time zone.
export function findMyHousehold(personId: string, tx?: Tx) {
	return (tx ?? db)
		.select({
			id: people.id,
			memberId: people.memberId,
			fullName: people.fullName,
			nickname: people.nickname,
			sex: people.sex,
			birthDate: people.birthDate,
			phone: people.phone,
			email: people.email,
			identityType: people.identityType,
			identityNumber: people.identityNumber,
			addressLine: people.addressLine,
			countryCode: people.countryCode,
			provinceCode: people.provinceCode,
			cityCode: people.cityCode,
			provinceName: people.provinceName,
			cityName: people.cityName,
			cityLabel: sql<string>`coalesce(${cities.name}, ${people.cityName})`,
			provinceLabel: sql<string | null>`coalesce(${provinces.name}, ${people.provinceName})`,
			householdRelation: people.householdRelation,
			householdId: people.householdId,
			homeBranchId: people.homeBranchId,
			updatedAt: people.updatedAt,
			timezone: branches.timezone
		})
		.from(me)
		.innerJoin(households, and(eq(households.id, me.householdId), isNull(households.deletedAt)))
		.innerJoin(people, and(eq(people.householdId, me.householdId), isNull(people.deletedAt)))
		.innerJoin(branches, eq(branches.id, me.homeBranchId))
		.leftJoin(cities, eq(cities.code, people.cityCode))
		.leftJoin(provinces, eq(provinces.code, people.provinceCode))
		.where(and(eq(me.id, personId), isNull(me.deletedAt)))
		.orderBy(asc(people.birthDate), asc(people.id));
}
