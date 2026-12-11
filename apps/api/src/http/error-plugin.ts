import { Elysia } from 'elysia';
import { ZodError } from 'zod';
import {
	BusyError,
	ConflictError,
	CounterAmountError,
	ForbiddenError,
	NotFoundError,
	SpeakerBusyError,
	TooManyRequestsError,
	UnauthorizedError,
	ValidationError,
	WrongEventError
} from '../errors';

function fieldMessages(issues: { path: PropertyKey[] | string; message: string }[]) {
	const fields = new Map<string, string>();
	for (const issue of issues) {
		const path = Array.isArray(issue.path) ? issue.path.join('.') : issue.path;
		if (!fields.has(path)) {
			fields.set(path, /^error_[a-z0-9_]+$/.test(issue.message) ? issue.message : 'error_invalid');
		}
	}
	return Object.fromEntries(fields);
}

function logUnexpectedError(error: unknown) {
	const { name, message, stack } = error instanceof Error ? error : new Error(String(error));
	const safeMessage = message.split(/\bparams:/i, 1)[0].trimEnd();
	// Bun includes the original message above the stack frames.
	console.error({ name, message: safeMessage, stack: stack?.replace(message, () => safeMessage) });
}

export const errorPlugin = new Elysia({ name: 'errors' }).onError(
	{ as: 'global' },
	({ code, error, status }) => {
		if (error instanceof NotFoundError) return status(404, { code: error.code });
		if (error instanceof BusyError) return status(503, { code: error.code });
		if (code === 'NOT_FOUND') return status(404, { code: 'error_not_found' });
		if (error instanceof ForbiddenError)
			return status(403, {
				code: 'error_forbidden',
				...(error.fields && { fields: error.fields })
			});
		if (code === 'PARSE') return status(400, { code: 'error_invalid' });
		if (error instanceof CounterAmountError)
			return status(400, { code: 'error_invalid', fields: error.fields, quote: error.quote });
		if (error instanceof ValidationError)
			return status(400, { code: 'error_invalid', fields: error.fields });
		if (error instanceof ZodError)
			return status(400, { code: 'error_invalid', fields: fieldMessages(error.issues) });
		if (code === 'VALIDATION' && error.type !== 'response')
			return status(400, { code: 'error_invalid', fields: fieldMessages(error.all) });
		if (error instanceof SpeakerBusyError)
			return status(409, { code: 'error_speaker_busy', clash: error.clash });
		if (error instanceof WrongEventError)
			return status(409, {
				code: error.code,
				eventTitle: error.eventTitle,
				sessionName: error.sessionName
			});
		if (error instanceof ConflictError) return status(409, { code: error.code });
		if (error instanceof UnauthorizedError) return status(401, { code: error.code });
		if (error instanceof TooManyRequestsError) return status(429, { code: error.code });

		logUnexpectedError(error);
		return status(500, { code: 'error_unexpected' });
	}
);
