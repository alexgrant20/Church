import type { Tx } from '../../db/client';
import { NotFoundError, ValidationError } from '../../errors';
import { cityList, findCities, findCity, provinceExists, provinceList } from './repository';

export const listProvinces = provinceList;

export async function listCities(provinceCode: string) {
	if (!(await provinceExists(provinceCode))) throw new NotFoundError();
	return cityList(provinceCode);
}

export async function cityBelongsTo(tx: Tx, provinceCode: string, cityCode: string) {
	return !!(await findCity(tx, provinceCode, cityCode));
}

type Place = { countryCode?: string; provinceCode?: string | null; cityCode?: string | null };

// The shared schema checks the code shapes; this checks that each Indonesian city exists in its province.
export async function assertCitiesExist(tx: Tx, places: Place[]) {
	const wanted = places.filter((place) => place.countryCode === 'ID' && place.cityCode);
	if (!wanted.length) return;
	const found = await findCities(tx, [...new Set(wanted.map((place) => place.cityCode!))]);
	const province = new Map(found.map((city) => [city.code, city.provinceCode]));
	if (wanted.some((place) => province.get(place.cityCode!) !== place.provinceCode)) {
		throw new ValidationError({ cityCode: 'error_invalid' });
	}
}
