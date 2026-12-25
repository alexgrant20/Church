import { asc, eq, inArray } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { cities, provinces } from '../../db/schema';

// Not paginated: 38 provinces, and one province has at most about 40 cities.
export function provinceList() {
	return db.select().from(provinces).orderBy(asc(provinces.name));
}

export async function provinceExists(code: string) {
	const [row] = await db
		.select({ code: provinces.code })
		.from(provinces)
		.where(eq(provinces.code, code));
	return !!row;
}

export function cityList(provinceCode: string) {
	return db
		.select({ code: cities.code, name: cities.name })
		.from(cities)
		.where(eq(cities.provinceCode, provinceCode))
		.orderBy(asc(cities.name));
}

export function findCities(tx: Tx, codes: string[]) {
	return tx
		.select({ code: cities.code, provinceCode: cities.provinceCode })
		.from(cities)
		.where(inArray(cities.code, codes));
}
