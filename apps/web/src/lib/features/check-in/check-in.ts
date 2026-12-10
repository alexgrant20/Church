import { checkInInput, type MemberServiceCheckIn } from '@grii/shared';

export type CheckInMethod = 'home' | 'check_in_page';

export function defaultSelection(
	household: Pick<MemberServiceCheckIn['household'][number], 'personId' | 'checkedIn'>[]
) {
	return household.filter(({ checkedIn }) => !checkedIn).map(({ personId }) => personId);
}

export async function checkIn(serviceId: string, personIds: string[], method: CheckInMethod) {
	// Loaded lazily so bun test can import this file without the SvelteKit-only API client.
	const { api, call } = await import('../../api/api');
	return call(api['check-in'].post(checkInInput.parse({ serviceId, personIds, method })));
}
