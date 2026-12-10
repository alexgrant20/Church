import { m } from '$lib/paraglide/messages.js';
import type { DraftPerson } from './booking';

export function personLabel(person: DraftPerson, index: number) {
	return person.displayName || person.name?.trim() || m.booking_guest_person({ number: index + 1 });
}
