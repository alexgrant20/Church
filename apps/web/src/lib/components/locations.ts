import { countryCodes } from '@grii/shared';
import { api, call } from '$lib/api/api';
import type { SelectItem } from './search-select';

export type Address = {
	addressLine: string;
	countryCode: string;
	provinceCode?: string | null;
	cityCode?: string | null;
	provinceName?: string | null;
	cityName?: string | null;
};

const asItems = (rows: { code: string; name: string }[]): SelectItem[] =>
	rows.map(({ code, name }) => ({ value: code, label: name }));

// Provinces and cities never change while the app is open, so each list loads once.
let provinces: Promise<SelectItem[]> | undefined;
const cities = new Map<string, Promise<SelectItem[]>>();

export function loadProvinces() {
	provinces ??= call(api.locations.provinces.get()).then(asItems);
	provinces.catch(() => (provinces = undefined));
	return provinces;
}

export function loadCities(provinceCode: string) {
	let list = cities.get(provinceCode);
	if (!list) {
		list = call(api.locations.provinces({ code: provinceCode }).cities.get()).then(asItems);
		list.catch(() => cities.delete(provinceCode));
		cities.set(provinceCode, list);
	}
	return list;
}

export function countryItems(locale: string): SelectItem[] {
	const names = new Intl.DisplayNames([locale], { type: 'region' });
	const items = countryCodes.map((code) => ({ value: code, label: names.of(code) ?? code }));
	items.sort((a, b) =>
		a.value === 'ID' ? -1 : b.value === 'ID' ? 1 : a.label.localeCompare(b.label)
	);
	return items;
}
