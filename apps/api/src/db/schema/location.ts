import { index, pgTable, varchar } from 'drizzle-orm/pg-core';

// Reference data (Kemendagri region codes), not church data: no soft delete, no audit.
export const provinces = pgTable('provinces', {
	code: varchar({ length: 2 }).primaryKey(),
	name: varchar({ length: 100 }).notNull()
});

export const cities = pgTable(
	'cities',
	{
		code: varchar({ length: 5 }).primaryKey(),
		provinceCode: varchar({ length: 2 })
			.notNull()
			.references(() => provinces.code),
		name: varchar({ length: 100 }).notNull()
	},
	(t) => [index('cities_province_code').on(t.provinceCode)]
);
