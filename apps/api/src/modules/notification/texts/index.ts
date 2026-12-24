import type { Locale } from '@grii/shared';
import { en } from './en';
import { id } from './id';

export type MailText = { subject: string; body: string };

export type Texts = {
	signInCode: (code: string) => MailText;
	passwordCode: (code: string) => MailText;
	emailCode: (code: string) => MailText;
	registrationApproved: () => MailText;
	registrationDeclined: (reason: string) => MailText;
	setPassword: () => MailText;
	loginRequestDeclined: (reason: string) => MailText;
};

/** A language without texts yet counts as Indonesian. */
export function textsFor(locale: Locale | null | undefined): Texts {
	return locale === 'en' ? en : id;
}
