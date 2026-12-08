import type { Tx } from '../../db/client';
import { NotFoundError } from '../../errors';
import { cityList, findCity, provinceExists, provinceList } from './repository';

export const listProvinces = provinceList;

export async function listCities(provinceCode: string) {
	if (!(await provinceExists(provinceCode))) throw new NotFoundError();
	return cityList(provinceCode);
}

export async function cityBelongsTo(tx: Tx, provinceCode: string, cityCode: string) {
	return !!(await findCity(tx, provinceCode, cityCode));
}
