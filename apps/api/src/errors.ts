import type { BookingQuote } from '@grii/shared';

export class NotFoundError extends Error {
	constructor(readonly code = 'error_not_found') {
		super(code);
	}
}
export class ForbiddenError extends Error {
	constructor(readonly fields?: Record<string, string>) {
		super();
	}
}
export class ConflictError extends Error {
	constructor(readonly code = 'error_conflict') {
		super(code);
	}
}
export class WrongEventError extends ConflictError {
	constructor(
		readonly eventTitle: string,
		readonly sessionName: string
	) {
		super('error_wrong_event');
	}
}

export class SpeakerBusyError extends ConflictError {
	constructor(
		readonly clash: {
			branchName: string;
			serviceName: string;
			startsAt: string;
			endsAt: string;
			timezone: string;
		}
	) {
		super('error_speaker_busy');
	}
}

export class TooManyRequestsError extends Error {
	constructor(readonly code = 'error_try_again_later') {
		super(code);
	}
}
export class BusyError extends Error {
	readonly code = 'error_busy';
}

export class ValidationError extends Error {
	constructor(readonly fields: Record<string, string>) {
		super();
	}
}

export class CounterAmountError extends ValidationError {
	constructor(readonly quote: BookingQuote) {
		super({ amount: 'error_not_amount_due' });
	}
}

export class UnauthorizedError extends Error {
	constructor(readonly code: string) {
		super(code);
	}
}
