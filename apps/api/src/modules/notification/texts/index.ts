import type { Locale } from '@grii/shared';
import type { TextLocale } from '../when';
import { en } from './en';
import { id } from './id';

export type MailText = { subject: string; body: string };

export type Texts = {
	locale: TextLocale;
	signInCode: (code: string) => MailText;
	passwordCode: (code: string) => MailText;
	emailCode: (code: string) => MailText;
	registrationApproved: () => MailText;
	registrationDeclined: (reason: string) => MailText;
	setPassword: () => MailText;
	loginRequestDeclined: (reason: string) => MailText;
	preachingMoved: (before: string, after: string) => string;
	completeBooking: string;
	waitlisted: string;
	bookingConfirmed: (event: string) => string;
	placeFree: (event: string) => string;
	guest: (number: number) => string;
	completeBefore: (when: string) => string;
	total: string;
	paid: string;
	ticketCode: string;
	preachingScheduled: string;
	preachingChanged: string;
	preachingRemoved: string;
	servicesFrom: (count: number, when: string) => string;
	additionApproved: (name: string) => string;
	additionDeclined: (name: string) => string;
	reason: (reason: string) => string;
};

/** A language without texts yet counts as Indonesian. */
export function textsFor(locale: Locale | null | undefined): Texts {
	return locale === 'en' ? en : id;
}
