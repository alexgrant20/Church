export const currencies = { IDR: 0, JPY: 0, SGD: 2, MYR: 2, AUD: 2, EUR: 2 } as const;
export type Currency = keyof typeof currencies;

export function formatMoney(amount: number, currency: Currency): string {
	const decimals = currencies[currency];
	return new Intl.NumberFormat(currency === 'IDR' ? 'id-ID' : 'en', {
		style: 'currency',
		currency,
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals
	}).format(amount / 10 ** decimals);
}

export function toMinor(input: string, currency: Currency): number | null {
	const decimals = currencies[currency];
	const value = input.trim();
	const match =
		currency === 'IDR'
			? /^(-?)(\d+|\d{1,3}(?:\.\d{3})+)$/.exec(value)
			: /^(-?)(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(value);
	if (!match) return null;
	const [, sign, whole, fraction = ''] = match;
	if (fraction.length > decimals) return null;
	const minor = Number(sign + whole.replace(/[.,]/g, '') + fraction.padEnd(decimals, '0'));
	return Number.isSafeInteger(minor) ? minor : null;
}
