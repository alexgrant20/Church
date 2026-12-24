import { db } from '../../db/client';
import { roleAssignments } from '../../db/schema';
import { bookingFixture } from '../event/booking/test-fixtures';
import { createBooking } from '../event/booking/service';
import { memberCookie } from '../event/booking/test-fixtures';
import { seedHousehold, callerAt } from '../person/test-fixtures';

export async function usherCookie(branchId: string) {
	const {
		people: [{ id: personId }]
	} = await seedHousehold(branchId);
	await db.insert(roleAssignments).values({ personId, branchId, role: 'usher' });
	return memberCookie(personId);
}

export async function pendingBooking(options: Parameters<typeof bookingFixture>[0] = {}) {
	const f = await bookingFixture({ account: true, price: 1900000, ...options });
	const { actor, input } = await f.member();
	const { bookingId: id } = await createBooking(actor, f.event.id, input, callerAt(actor.personId));
	return { ...f, actor, input, id };
}

export function moveHold(id: string, seconds: number) {
	return db.$client`update bookings set hold_until = now() + ${seconds} * interval '1 second' where id = ${id}`;
}
