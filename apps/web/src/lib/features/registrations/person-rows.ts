import { formatAddress, personValue } from '$lib/utils/format';
import { m } from '$lib/paraglide/messages.js';
import { loadCities, loadProvinces, type Address } from '../../components/locations';

export type ComparablePerson = Address & {
	fullName: string;
	nickname?: string | null;
	sex: string;
	birthDate: string;
	householdRelation: string;
	identityNumber?: string | null;
	phone?: string | null;
	email?: string | null;
};

export type PersonRow = { label: string; value: string; mono?: boolean };

const labelOf = async (list: Promise<{ value: string; label: string }[]>, code: string) =>
	(await list.catch(() => [])).find((item) => item.value === code)?.label ?? code;

// Submitted people carry only province and city codes; staff read names.
export async function addressOf(person: Address) {
	const { provinceCode, cityCode } = person;
	const provinceLabel = provinceCode
		? await labelOf(loadProvinces(), provinceCode)
		: person.provinceName;
	const cityLabel =
		provinceCode && cityCode ? await labelOf(loadCities(provinceCode), cityCode) : person.cityName;
	return formatAddress({ ...person, provinceLabel, cityLabel });
}

export function personRows(person: ComparablePerson, address: string): PersonRow[] {
	const value = (text: string | null | undefined) => text || m.missing_value();
	return [
		{ label: m.full_name(), value: person.fullName },
		{ label: m.nickname(), value: value(person.nickname) },
		{ label: m.sex(), value: personValue('sex', person.sex) },
		{ label: m.birth_date(), value: personValue('birthDate', person.birthDate) },
		{
			label: m.household_relation(),
			value: personValue('householdRelation', person.householdRelation)
		},
		{ label: m.identity_number(), value: value(person.identityNumber), mono: true },
		{ label: m.phone(), value: value(person.phone) },
		{ label: m.email(), value: value(person.email) },
		{ label: m.address(), value: value(address) }
	];
}
