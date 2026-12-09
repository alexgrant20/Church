export class NotFoundError extends Error {}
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

export class TooManyRequestsError extends Error {}

export class ValidationError extends Error {
	constructor(readonly fields: Record<string, string>) {
		super();
	}
}

export class UnauthorizedError extends Error {
	constructor(readonly code: string) {
		super(code);
	}
}
