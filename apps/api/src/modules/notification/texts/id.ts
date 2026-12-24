import { formatWhen } from '../when';
import type { Texts } from './index';
import { preachingMove, preachingSpot } from './lines';

const lasts = 'Kode ini berlaku 5 menit.';

const declined = (subject: string, reason: string) => ({
	subject,
	body: `${subject}.\nAlasan: ${reason}`
});

const completeBefore = (at: Date | string, timezone: string) =>
	`Selesaikan sebelum ${formatWhen(at, timezone, 'id')}.`;
const bookingConfirmed = (event: string) => `Pendaftaran acara terkonfirmasi: ${event}`;
const placeFree = (event: string) => `Tempat tersedia: ${event}`;

export const id: Texts = {
	locale: 'id',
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
		declined('Permintaan akses masuk Anda belum dapat disetujui', reason),
	preachingMoved: (before, after) => `Sebelumnya: ${before}\nSekarang: ${after}`,
	completeBooking: 'Selesaikan pendaftaran acara Anda',
	waitlisted: 'Anda masuk daftar tunggu',
	guest: (number) => 'Tamu ' + number,
	bookingConfirmed,
	placeFree,
	completeBefore,
	total: 'Total',
	paid: 'Sudah dibayar',
	ticketCode: 'Kode tiket',
	lines: {
		booking_confirmed: ({ event }) => ({
			title: bookingConfirmed(event),
			detail: null
		}),
		booking_offer: ({ event, holdUntil, timezone }, now) => ({
			title: placeFree(event),
			detail: now < new Date(holdUntil) ? completeBefore(holdUntil, timezone) : null
		}),
		preaching_scheduled: (data) => ({
			title: 'Anda dijadwalkan berkhotbah',
			detail:
				data.count > 1
					? `${data.count} ibadah, mulai ${formatWhen(data.startsAt, data.timezone, 'id')}`
					: preachingSpot(data, 'id')
		}),
		preaching_changed: (data) => ({
			title: 'Jadwal khotbah berubah',
			detail: preachingMove(data, 'id')
		}),
		preaching_removed: (data) => ({
			title: 'Anda tidak lagi dijadwalkan berkhotbah',
			detail: preachingSpot(data, 'id')
		}),
		addition_approved: ({ name }) => ({
			title: `Penambahan anggota keluarga disetujui: ${name}`,
			detail: null
		}),
		addition_declined: ({ name, reason }) => ({
			title: `Penambahan anggota keluarga ditolak: ${name}`,
			detail: `Alasan: ${reason}`
		})
	}
};
