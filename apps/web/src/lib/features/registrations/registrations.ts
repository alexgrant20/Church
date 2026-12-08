import { api, call } from '$lib/api/api';

export function registrationPage(cursor: string | null, branchId: string | null) {
	return call(
		api.registrations.get({
			query: { cursor: cursor ?? undefined, branchId: branchId ?? undefined, limit: 50 }
		})
	);
}

export function loginRequestPage(cursor: string | null, branchId: string | null) {
	return call(
		api['login-requests'].get({
			query: { cursor: cursor ?? undefined, branchId: branchId ?? undefined, limit: 50 }
		})
	);
}

export type QueueItem = Awaited<ReturnType<typeof registrationPage>>['items'][number];
export type LoginRequest = Awaited<ReturnType<typeof loginRequestPage>>['items'][number];

export const registrationUrl = (token: string) => `${location.origin}/register/${token}`;

export function getRegistration(id: string) {
	return call(api.registrations({ id }).get());
}

export type RegistrationDetail = Awaited<ReturnType<typeof getRegistration>>;
export type DetailPerson = RegistrationDetail['people'][number];
