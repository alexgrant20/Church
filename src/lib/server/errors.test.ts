import { describe, expect, it } from 'vitest';
import { isHttpError } from '@sveltejs/kit';
import { ForbiddenError, mapErrorToHttp, NotFoundError, ValidationError } from './errors';

const thrown = (err: unknown) => {
	try {
		mapErrorToHttp(err);
	} catch (e) {
		return e;
	}
};

describe('mapErrorToHttp', () => {
	it('maps known errors to their status', () => {
		expect(thrown(new NotFoundError('Person', 'x'))).toMatchObject({ status: 404 });
		expect(thrown(new ForbiddenError())).toMatchObject({ status: 403 });
		expect(thrown(new ValidationError('error_x'))).toMatchObject({ status: 400 });
	});

	// handleError only sees unexpected errors, so it can log them to error_logs.
	it('rethrows an unexpected error as it is', () => {
		const err = new Error('boom');
		const out = thrown(err);
		expect(out).toBe(err);
		expect(isHttpError(out)).toBe(false);
	});
});
