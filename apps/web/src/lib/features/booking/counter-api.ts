import { counterBookingInput, toMinor, type EventDetail } from '@grii/shared';
import { api, ApiError, call } from '$lib/api/api';
import { issueFields } from '$lib/utils/form';
import { moneyInput } from '$lib/utils/money';
import { counterBody, type Draft } from './booking';

export function getCounterEvent(id: string) {
	return call(api.door['counter-events']({ id }).get());
}

export function counterRegister(id: string, sessionId: string, q: string, cursor: string | null) {
	return call(
		api.door['counter-events']({ id }).people.get({
			query: {
				sessionId,
				q,
				cursor: cursor ?? undefined
			}
		})
	);
}

export async function createCounterBooking(
	event: EventDetail,
	draft: Draft,
	total: number,
	text: string,
	method: string
) {
	const amount = toMinor(text, event.currency);
	if (total > 0 && amount !== total)
		throw new ApiError(422, 'error_invalid', { amount: 'error_counter_amount' });
	const result = counterBookingInput.safeParse({
		...counterBody(draft),
		payment: total > 0 ? { amount, method } : undefined
	});
	if (!result.success) throw new ApiError(422, 'error_invalid', issueFields(result.error));
	try {
		return await call(api.events({ id: event.id })['counter-bookings'].post(result.data));
	} catch (error) {
		if (error instanceof ApiError && error.fields?.amount === 'error_not_amount_due' && error.quote)
			return { quote: error.quote, amount: moneyInput(error.quote.total, event.currency) };
		throw error;
	}
}
