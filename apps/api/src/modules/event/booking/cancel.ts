import { eventText } from '@grii/shared';
import { z } from 'zod';
import { inTransaction } from '../../../db/client';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { getAccessibleBranchIds } from '../../scope/scope';
import { placeMoves } from './place-moves';
import { lockEventAndBooking, paidAmount } from './repository';
import { withBookingSlot } from './slot';

const cancelInput = z.object({ reason: eventText(1000).optional() });

export function cancelBooking(actor: Actor, bookingId: string, input: unknown, now = new Date()) {
	const { reason } = cancelInput.parse(input ?? {});
	return withBookingSlot(() =>
		inTransaction(async (tx) => {
			const { event, booking } = await lockEventAndBooking(tx, bookingId);
			const scope = getAccessibleBranchIds(actor);
			const admin = scope === 'all' || scope.includes(event.branchId);
			if (!admin && actor.personId !== booking.bookerPersonId) throw new NotFoundError();
			const paid = await paidAmount(tx, booking.id);
			if (!admin && (paid > 0 || !['pending', 'waitlisted'].includes(booking.status)))
				throw new ForbiddenError();
			if (admin && !reason) throw new ValidationError({ reason: 'error_required' });
			if (booking.status === 'cancelled')
				return { status: booking.status, refundDue: booking.refundDue };
			const { row } = await placeMoves.release(tx, event, booking, 'cancelled', now, {
				reason,
				actor: actor.personId,
				paid
			});
			return { status: row.status, refundDue: row.refundDue };
		})
	);
}
