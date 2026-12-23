import { formatMoney, type Currency } from '@grii/shared';
import { m } from '$lib/paraglide/messages.js';
import { dateLocale } from '$lib/utils/locale';

export function priceLabel(
	ticket: { price: number; earlyPrice: number | null; earlyUntil: string | Date | null },
	currency: Currency,
	timezone: string,
	now = new Date()
) {
	if (ticket.earlyPrice != null && ticket.earlyUntil && new Date(ticket.earlyUntil) > now) {
		const date = new Intl.DateTimeFormat(dateLocale(), {
			day: 'numeric',
			month: 'short',
			timeZone: timezone
		}).format(new Date(ticket.earlyUntil));
		return m.setup_early_label({ price: formatMoney(ticket.earlyPrice, currency), date });
	}
	return formatMoney(ticket.price, currency);
}
