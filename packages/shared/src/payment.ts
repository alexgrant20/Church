import { z } from 'zod';
import { bookingInput } from './booking';
import { eventText } from './event';

export const adjustInput = z.object({
	amount: z.int('error_invalid'),
	reason: eventText(300)
});

export const refundInput = z.object({
	amount: z.int('error_invalid').positive('error_invalid'),
	note: eventText(300)
});

export const recordPaymentInput = z.object({
	method: z.enum(['cash', 'qris', 'transfer'], 'error_invalid'),
	amount: z.int('error_invalid').positive('error_not_amount_due'),
	note: eventText(300).optional()
});

export const counterBookingInput = bookingInput.extend({
	guest: bookingInput.shape.guest
		.unwrap()
		.omit({ consent: true })
		.extend({
			phone: eventText(40).optional()
		})
		.optional(),
	payment: recordPaymentInput.optional()
});

export type RecordPaymentInput = z.infer<typeof recordPaymentInput>;
export type CounterBookingInput = z.infer<typeof counterBookingInput>;
export type PaymentView = {
	id: string;
	provider: 'midtrans' | 'counter';
	method: string;
	amount: number;
	status: 'pending' | 'paid' | 'failed';
	note: string | null;
	recordedByPersonId: string | null;
	paidAt: string | null;
};
