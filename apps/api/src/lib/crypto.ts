import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { config } from '../config';

const keys = {
	identity: Buffer.from(config.IDENTITY_ENCRYPTION_KEY, 'base64'),
	secrets: Buffer.from(config.SECRETS_ENCRYPTION_KEY, 'base64')
};
const hashKey = Buffer.from(config.IDENTITY_HASH_KEY, 'base64');
const version = 1;
const ivSize = 12;
const tagSize = 16;

export function encryptValue(plain: string, key: keyof typeof keys): Buffer {
	const iv = randomBytes(ivSize);
	const cipher = createCipheriv('aes-256-gcm', keys[key], iv);
	// Binding the version byte stops anyone relabelling a ciphertext as another version.
	cipher.setAAD(Buffer.from([version]));
	return Buffer.concat([
		Buffer.from([version]),
		iv,
		cipher.update(plain, 'utf8'),
		cipher.final(),
		cipher.getAuthTag()
	]);
}

export function decryptValue(sealed: Buffer, key: keyof typeof keys): string {
	if (sealed[0] !== version) throw new Error('Unsupported cipher version');
	if (sealed.length < 1 + ivSize + tagSize) throw new Error('Invalid sealed value');
	const iv = sealed.subarray(1, 1 + ivSize);
	const decipher = createDecipheriv('aes-256-gcm', keys[key], iv);
	decipher.setAAD(Buffer.from([version]));
	decipher.setAuthTag(sealed.subarray(-tagSize));
	return Buffer.concat([
		decipher.update(sealed.subarray(1 + ivSize, -tagSize)),
		decipher.final()
	]).toString('utf8');
}

export function keyedHash(value: string): Buffer {
	return createHmac('sha256', hashKey).update(value).digest();
}
