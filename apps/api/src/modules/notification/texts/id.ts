import type { Texts } from './index';

const lasts = 'Kode ini berlaku 5 menit.';

const declined = (subject: string, reason: string) => ({
	subject,
	body: `${subject}.\nAlasan: ${reason}`
});

export const id: Texts = {
	signInCode: (code) => ({
		subject: 'Kode masuk GRII',
		body: `Kode masuk Anda adalah ${code}. ${lasts}`
	}),
	passwordCode: (code) => ({
		subject: 'Kode kata sandi GRII',
		body: `Kode kata sandi Anda adalah ${code}. ${lasts}`
	}),
	emailCode: (code) => ({ subject: 'Kode email GRII', body: `Kode Anda adalah ${code}. ${lasts}` }),
	registrationApproved: () => ({
		subject: 'Pendaftaran Anda disetujui',
		body: 'Cabang Anda telah menyetujui pendaftaran Anda. Data Anda sudah tercatat di gereja.'
	}),
	registrationDeclined: (reason) => declined('Pendaftaran Anda belum dapat disetujui', reason),
	setPassword: () => ({
		subject: 'Buat kata sandi Anda',
		body: 'Sebuah akun telah dibuat untuk email ini. Buka halaman masuk, pilih "Buat atau atur ulang kata sandi", lalu masukkan email ini untuk membuat kata sandi Anda.'
	}),
	loginRequestDeclined: (reason) =>
		declined('Permintaan akses masuk Anda belum dapat disetujui', reason)
};
