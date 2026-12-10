import { z } from 'zod';

const jakartaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' });

export function jakartaToday(now = new Date()) {
	return jakartaDate.format(now);
}

export function normalizeIdentity(value: string) {
	return value.replace(/\s+/g, '').toUpperCase();
}

export const identityFields = {
	identityType: z.enum(['nik', 'passport'], 'error_invalid').nullish(),
	identityNumber: z
		.string('error_invalid')
		.transform((value) => normalizeIdentity(value) || null)
		.nullish()
};

const formats = { nik: /^\d{16}$/, passport: /^[A-Z0-9]{6,20}$/ };

// Whole years on the given YYYY-MM-DD day; a 29 February birthday counts from 1 March.
export function ageOn(birthDate: string, today: string) {
	const age = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
	return today.slice(5) < birthDate.slice(5) ? age - 1 : age;
}

export function isBaby(birthDate: string, today = jakartaToday()) {
	const yearAgo = String(Number(today.slice(0, 4)) - 1).padStart(4, '0') + today.slice(4);
	return birthDate > yearAgo;
}

type IdentityValue = {
	identityType?: 'nik' | 'passport' | null;
	identityNumber?: string | null;
	birthDate?: string;
};

export function refineIdentity(
	value: IdentityValue,
	ctx: z.RefinementCtx,
	{ required }: { required: boolean }
) {
	const fail = (field: 'identityType' | 'identityNumber', message: string) =>
		ctx.addIssue({ code: 'custom', path: [field], message });
	const { identityType: type, identityNumber: number } = value;
	if (number && !type) return fail('identityType', 'error_required');
	if (type && !number) return fail('identityNumber', 'error_required');
	if (type && number && !formats[type].test(number)) return fail('identityNumber', 'error_invalid');
	if (!number && required && value.birthDate && !isBaby(value.birthDate)) {
		fail('identityNumber', 'error_required');
	}
}

export function maskIdentity(_type: 'nik' | 'passport', number: string) {
	return '•'.repeat(Math.max(0, number.length - 4)) + number.slice(-4);
}
