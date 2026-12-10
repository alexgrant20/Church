import { isNull, sql } from 'drizzle-orm';
import {
	char,
	check,
	date,
	index,
	pgEnum,
	pgTable,
	timestamp,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { branches } from './branch';
import { bytea, updatedAt } from './columns';
import { cities, provinces } from './location';

export const sex = pgEnum('sex', ['male', 'female']);
export const identityType = pgEnum('identity_type', ['nik', 'passport']);
export const householdRelation = pgEnum('household_relation', ['head', 'spouse', 'child', 'other']);

export const households = pgTable('households', {
	id: uuid()
		.primaryKey()
		.default(sql`uuidv7()`),
	deletedAt: timestamp({ withTimezone: true }),
	createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
	// Scoped household updates join people, which also has an updated_at column.
	updatedAt: updatedAt(sql`households.updated_at`)
});

export const people = pgTable(
	'people',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		memberId: varchar({ length: 20 })
			.notNull()
			.default(sql`next_member_id()`),
		fullName: varchar({ length: 255 }).notNull(),
		nickname: varchar({ length: 100 }),
		sex: sex().notNull(),
		birthDate: date().notNull(),
		phone: varchar({ length: 20 }),
		email: varchar({ length: 255 }),
		identityType: identityType(),
		identityCipher: bytea(),
		identityHash: bytea(),
		identityMasked: varchar({ length: 20 }),
		addressLine: varchar({ length: 500 }).notNull(),
		countryCode: char({ length: 2 }).default('ID').notNull(),
		provinceCode: varchar({ length: 2 }).references(() => provinces.code),
		cityCode: varchar({ length: 5 }).references(() => cities.code),
		provinceName: varchar({ length: 150 }),
		cityName: varchar({ length: 150 }),
		homeBranchId: uuid()
			.notNull()
			.references(() => branches.id),
		householdId: uuid()
			.notNull()
			.references(() => households.id),
		householdRelation: householdRelation().notNull(),
		deletedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('people_branch_name_id').on(t.homeBranchId, t.fullName, t.id).where(isNull(t.deletedAt)),
		index('people_name_id').on(t.fullName, t.id).where(isNull(t.deletedAt)),
		index('people_household_id').on(t.householdId),
		index('people_full_name_trgm')
			.using('gin', t.fullName.op('gin_trgm_ops'))
			.where(isNull(t.deletedAt)),
		index('people_nickname_trgm')
			.using('gin', t.nickname.op('gin_trgm_ops'))
			.where(isNull(t.deletedAt)),
		uniqueIndex('people_member_id').on(t.memberId),
		uniqueIndex('people_identity_live')
			.on(t.identityType, t.identityHash)
			.where(isNull(t.deletedAt)),
		uniqueIndex('people_email_live')
			.on(t.email)
			.where(sql`${t.email} is not null and ${t.deletedAt} is null`),
		index('people_city_code').on(t.cityCode),
		check('people_identity_pair', sql`(${t.identityType} is null) = (${t.identityHash} is null)`),
		check(
			'people_identity_seal',
			sql`(${t.identityHash} is null) = (${t.identityCipher} is null) and
				(${t.identityHash} is null) = (${t.identityMasked} is null)`
		),
		check(
			'people_location_shape',
			sql`(${t.countryCode} = 'ID') = (${t.provinceCode} is not null and ${t.cityCode} is not null and ${t.provinceName} is null and ${t.cityName} is null) and (${t.countryCode} = 'ID' or ${t.cityName} is not null)`
		),
		uniqueIndex('people_one_head_per_household')
			.on(t.householdId)
			.where(sql`${t.householdRelation} = 'head' and ${t.deletedAt} is null`)
	]
);
