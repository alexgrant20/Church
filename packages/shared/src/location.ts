import { z } from 'zod';

export const countryCodes = (
	'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ ' +
	'BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM ' +
	'DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS ' +
	'GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN ' +
	'KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ ' +
	'MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM ' +
	'PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV ' +
	'SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI ' +
	'VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

const countries = new Set(countryCodes);
const placeName = z
	.string('error_invalid')
	.trim()
	.max(150, 'error_invalid')
	.regex(/^[^\0]*$/, 'error_invalid')
	.transform((value) => value || null)
	.nullish();

export const locationFields = {
	countryCode: z
		.string('error_invalid')
		.trim()
		.toUpperCase()
		.refine((code) => countries.has(code), 'error_invalid')
		.default('ID'),
	provinceCode: z
		.string('error_invalid')
		.regex(/^\d{2}$/, 'error_invalid')
		.nullish(),
	cityCode: z
		.string('error_invalid')
		.regex(/^\d{2}\.\d{2}$/, 'error_invalid')
		.nullish(),
	provinceName: placeName,
	cityName: placeName
};

type LocationValue = {
	countryCode?: string;
	provinceCode?: string | null;
	cityCode?: string | null;
	provinceName?: string | null;
	cityName?: string | null;
};

// Indonesia uses Kemendagri codes; other countries use free-text names.
export function refineLocation(value: LocationValue, ctx: z.RefinementCtx) {
	const fail = (field: keyof LocationValue, message: string) =>
		ctx.addIssue({ code: 'custom', path: [field], message });
	const { provinceCode, cityCode } = value;
	if (value.countryCode === 'ID') {
		if (!provinceCode) fail('provinceCode', 'error_required');
		if (!cityCode) fail('cityCode', 'error_required');
		else if (provinceCode && !cityCode.startsWith(provinceCode + '.'))
			fail('cityCode', 'error_invalid');
		if (value.provinceName) fail('provinceName', 'error_invalid');
		if (value.cityName) fail('cityName', 'error_invalid');
		return;
	}
	if (provinceCode) fail('provinceCode', 'error_invalid');
	if (cityCode) fail('cityCode', 'error_invalid');
	if (!value.cityName) fail('cityName', 'error_required');
}

export const provinceCodeParams = z.object({ code: z.string().regex(/^\d{2}$/, 'error_invalid') });
