import { expect, test } from 'bun:test';
import { textsFor } from './index';

test('a language without texts counts as Indonesian', () => {
	for (const locale of ['zh-Hans', 'zh-Hant', null, undefined] as const)
		expect(textsFor(locale)).toBe(textsFor('id'));
	expect(textsFor('en')).not.toBe(textsFor('id'));
});

test('code emails in both languages', () => {
	const id = textsFor('id');
	const en = textsFor('en');
	expect(id.signInCode('123456')).toEqual({
		subject: 'Kode masuk GRII',
		body: 'Kode masuk Anda adalah 123456. Kode ini berlaku 5 menit.'
	});
	expect(id.passwordCode('123456')).toEqual({
		subject: 'Kode kata sandi GRII',
		body: 'Kode kata sandi Anda adalah 123456. Kode ini berlaku 5 menit.'
	});
	expect(id.emailCode('123456')).toEqual({
		subject: 'Kode email GRII',
		body: 'Kode Anda adalah 123456. Kode ini berlaku 5 menit.'
	});
	expect(en.signInCode('123456')).toEqual({
		subject: 'GRII sign-in code',
		body: 'Your sign-in code is 123456. It expires in 5 minutes.'
	});
	expect(en.passwordCode('123456')).toEqual({
		subject: 'GRII password code',
		body: 'Your password code is 123456. It expires in 5 minutes.'
	});
	expect(en.emailCode('123456')).toEqual({
		subject: 'GRII email code',
		body: 'Your code is 123456. It expires in 5 minutes.'
	});
});
