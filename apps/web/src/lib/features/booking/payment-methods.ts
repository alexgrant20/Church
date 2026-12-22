import { m } from '$lib/paraglide/messages.js';

export const counterMethods = {
	cash: m.staff_booking_cash,
	qris: m.staff_booking_qris,
	transfer: m.staff_booking_transfer
};

export const paymentMethods = {
	...counterMethods,
	midtrans: m.staff_booking_midtrans,
	refund: m.staff_booking_refund_method
};

export function counterMethodsFor(allowTransfer: boolean) {
	return Object.entries(counterMethods)
		.filter(([value]) => allowTransfer || value !== 'transfer')
		.map(([value, label]) => ({ value, label: label() }));
}
