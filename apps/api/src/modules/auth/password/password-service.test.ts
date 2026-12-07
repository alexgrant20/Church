import { expect, spyOn, test } from 'bun:test';
import { ZodError } from 'zod';
import { requestPassword, setPassword } from './password-service';
import * as repository from '../repository';

test('requestPassword rejects malformed email before opening a transaction', async () => {
	using transaction = spyOn(repository, 'inTransaction');
	await expect(requestPassword('invalid')).rejects.toBeInstanceOf(ZodError);
	expect(transaction).not.toHaveBeenCalled();
});

test('setPassword validates the code and new password before opening a transaction', async () => {
	using transaction = spyOn(repository, 'inTransaction');
	await expect(setPassword('', 'invalid', 'new staff password')).rejects.toBeInstanceOf(ZodError);
	await expect(setPassword('', '123456', 'short')).rejects.toBeInstanceOf(ZodError);
	expect(transaction).not.toHaveBeenCalled();
});
