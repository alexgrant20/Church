import { findRegisteredBookingPeople } from './repository';

export function registeredBookingPeople(ids: string[]) {
	return ids.length ? findRegisteredBookingPeople(ids) : [];
}
