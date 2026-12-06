export class NotFoundError extends Error {}
export class ForbiddenError extends Error {}
export class ConflictError extends Error {}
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
