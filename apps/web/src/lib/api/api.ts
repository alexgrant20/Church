import { treaty } from '@elysiajs/eden';
import type { App } from '@grii/api';
import type { BookingQuote } from '@grii/shared';
import { z } from 'zod';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { session } from './session.svelte';
import { toast } from '../components/ui/sonner';
import { fieldError } from '$lib/utils/field-error';
import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime.js';

// Calendar dates and date-like names must round-trip through register forms as written.
// The language on screen goes along, so the API can write emails and notifications in it.
export const api = treaty<App>(location.origin, {
	parseDate: false,
	headers: () => ({ 'accept-language': getLocale() })
}).api;

const errorBody = z.object({
	code: z.string(),
	fields: z.record(z.string(), z.string()).optional(),
	eventTitle: z.string().optional(),
	sessionName: z.string().optional(),
	quote: z
		.object({
			total: z.number(),
			lines: z.array(
				z.object({
					index: z.int(),
					ticketTypeId: z.string(),
					price: z.number(),
					addOns: z.array(
						z.object({ addOnId: z.string(), choice: z.string().nullable(), price: z.number() })
					)
				})
			)
		})
		.optional(),
	clash: z
		.object({
			branchName: z.string(),
			serviceName: z.string(),
			timezone: z.string(),
			startsAt: z.string(),
			endsAt: z.string()
		})
		.optional()
});

type SpeakerClash = NonNullable<z.infer<typeof errorBody>['clash']>;

export class ApiError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		readonly fields?: Record<string, string>,
		readonly clash?: SpeakerClash,
		readonly eventTitle?: string,
		readonly sessionName?: string,
		readonly quote?: BookingQuote
	) {
		super(code);
	}
}

export function errorText(error: unknown) {
	return fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
}

type Result<T> =
	| { status: number; data: T; error: null }
	| { status: number; data: null; error: { value: unknown } };

let redirecting: Promise<void> | undefined;

function signedOut() {
	session.clear();
	toast.error(m.error_signed_out());
	return goto(resolve('/login'));
}

export async function call<T>(request: Promise<Result<T>>, allowGuest = false): Promise<T> {
	const result = await request.catch(() => {
		throw new ApiError(0, 'error_connection');
	});
	if (!result.error) return result.data;
	if (
		result.status === 401 &&
		!allowGuest &&
		!/^\/(login|password|register|login-request)(\/|$)/.test(location.pathname)
	) {
		redirecting ??= signedOut().finally(() => {
			redirecting = undefined;
		});
		await redirecting;
	}
	const body = errorBody.safeParse(result.error.value);
	throw new ApiError(
		result.status,
		body.data?.code ?? 'error_unexpected',
		body.data?.fields,
		body.data?.clash,
		body.data?.eventTitle,
		body.data?.sessionName,
		body.data?.quote
	);
}
