import nodemailer from 'nodemailer';
import { config } from '../../config';

const smtp =
	config.MAIL_TRANSPORT === 'smtp'
		? nodemailer.createTransport(
				{
					host: config.SMTP_HOST,
					port: config.SMTP_PORT,
					secure: config.SMTP_PORT === 465,
					requireTLS: true,
					auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD }
				},
				{ from: config.MAIL_FROM }
			)
		: null;

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
	if (!smtp) {
		// Development only: config refuses the log transport when NODE_ENV=production.
		console.log(JSON.stringify({ to, subject, text }));
		return;
	}
	try {
		await smtp.sendMail({ to, subject, text });
	} catch {
		// SMTP responses may quote the rejected message or credentials.
		throw new Error('Email delivery failed');
	}
}
