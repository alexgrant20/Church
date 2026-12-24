import type { Texts } from './index';

const lasts = 'Kode ini berlaku 5 menit.';

export const id: Texts = {
	signInCode: (code) => ({
		subject: 'Kode masuk GRII',
		body: `Kode masuk Anda adalah ${code}. ${lasts}`
	}),
	passwordCode: (code) => ({
		subject: 'Kode kata sandi GRII',
		body: `Kode kata sandi Anda adalah ${code}. ${lasts}`
	}),
	emailCode: (code) => ({ subject: 'Kode email GRII', body: `Kode Anda adalah ${code}. ${lasts}` })
};
