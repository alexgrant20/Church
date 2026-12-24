import { EventEmitter } from 'node:events';

// Requests made outside the app name no language, so their codes come in Indonesian.
export const codePattern =
	/^(?:Your (?:(?:sign-in|password) )?code is|Kode (?:masuk |kata sandi )?Anda adalah) (\d{6})\b/m;

export function createMailbox() {
	const received: { to: string; subject: string; text: string }[] = [];
	const events = new EventEmitter();
	return {
		collect(line: string) {
			if (!line.startsWith('{')) return;
			const { to, subject, text } = JSON.parse(line);
			if (typeof to !== 'string' || typeof subject !== 'string' || typeof text !== 'string') return;
			received.push({ to, subject, text });
			events.emit('mail');
		},
		waitForMail({ to, match }: { to: string; match: RegExp }) {
			const pattern = new RegExp(match.source, match.flags.replace(/[gy]/g, ''));
			return new Promise<{ text: string; link?: string }>((resolve, reject) => {
				const timer = setTimeout(() => {
					events.off('mail', read);
					reject(new Error(`No mail matching ${match} was sent to ${to}`));
				}, 5000);
				function read() {
					const index = received.findIndex(
						(mail) => mail.to === to && pattern.test(mail.subject + '\n' + mail.text)
					);
					if (index < 0) return;
					const [{ text }] = received.splice(index, 1);
					events.off('mail', read);
					clearTimeout(timer);
					resolve({ text, link: text.match(/https?:\/\/\S+/)?.[0] });
				}
				events.on('mail', read);
				read();
			});
		}
	};
}
