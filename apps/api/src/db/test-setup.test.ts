import { expect, test } from 'bun:test';
import { assertTestDatabaseUrl } from './test-setup';

test('requires the database name itself to end in _test', () => {
	const url = 'postgres://localhost/churchapp?application_name=churchapp_test';
	expect(() => assertTestDatabaseUrl(url)).toThrow('TEST_DATABASE_URL must name a *_test database');
});

test('accepts a test database URL with connection options', () => {
	expect(() =>
		assertTestDatabaseUrl('postgres://localhost/churchapp_test?sslmode=require')
	).not.toThrow();
});
