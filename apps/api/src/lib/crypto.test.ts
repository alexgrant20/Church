import { expect, test } from 'bun:test';
import { decryptValue, encryptValue, keyedHash } from './crypto';

test.each(['identity', 'secrets'] as const)('round trips with the %s key and fresh IVs', (key) => {
	const sealed = encryptValue('example', key);
	expect(decryptValue(sealed, key)).toBe('example');
	expect(encryptValue('example', key)).not.toEqual(sealed);
});

test('rejects modified ciphertext and unknown versions', () => {
	const sealed = encryptValue('example', 'identity');
	sealed[13] ^= 1;
	expect(() => decryptValue(sealed, 'identity')).toThrow();
	sealed[0] = 2;
	expect(() => decryptValue(sealed, 'identity')).toThrow('Unsupported cipher version');
});

test('hashes deterministically and distinguishes identity types', () => {
	const hash = keyedHash('nik:3174010101010001');
	expect(hash).toHaveLength(32);
	expect(hash).toEqual(keyedHash('nik:3174010101010001'));
	expect(hash).not.toEqual(keyedHash('passport:3174010101010001'));
});
