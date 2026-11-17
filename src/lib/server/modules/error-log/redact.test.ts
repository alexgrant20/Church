import { describe, expect, it } from 'vitest';
import { redact } from './redact';

describe('redact', () => {
	it('replaces emails, phone numbers, and 16-digit numbers', () => {
		const text = 'user budi@mail.test phone +6281234567890 or 081234567890 nik 3174012345670001';
		expect(redact(text)).toBe('user [redacted] phone [redacted] or [redacted] nik [redacted]');
	});

	// Postgres text cannot hold a NUL byte; one in an error message would make the log insert fail.
	it('removes NUL bytes', () => {
		expect(redact('bad \u0000 input')).toBe('bad  input');
	});

	it('keeps ordinary text and short numbers', () => {
		expect(redact('row 42 failed at line 17')).toBe('row 42 failed at line 17');
	});
});
