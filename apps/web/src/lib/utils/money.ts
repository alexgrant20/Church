import { formatMoney, type Currency } from '@grii/shared';

export function moneyInput(amount: number, currency: Currency) {
	return formatMoney(amount, currency).replace(/[^\d.,-]/g, '');
}
