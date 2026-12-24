import { formatWhen } from '../when';
import type { Texts } from './index';
import { preachingMove, preachingSpot } from './lines';

const lasts = 'It expires in 5 minutes.';

const declined = (subject: string, reason: string) => ({
	subject,
	body: `${subject}.\nReason: ${reason}`
});

export const en: Texts = {
	locale: 'en',
	signInCode: (code) => ({
		subject: 'GRII sign-in code',
		body: `Your sign-in code is ${code}. ${lasts}`
	}),
	passwordCode: (code) => ({
		subject: 'GRII password code',
		body: `Your password code is ${code}. ${lasts}`
	}),
	emailCode: (code) => ({ subject: 'GRII email code', body: `Your code is ${code}. ${lasts}` }),
	registrationApproved: () => ({
		subject: 'Your registration was approved',
		body: 'Your branch approved your registration. Welcome to the church register.'
	}),
	registrationDeclined: (reason) => declined('Your registration was not approved', reason),
	setPassword: () => ({
		subject: 'Set your password',
		body: 'An account was made for this email. Open the sign-in page, choose "Set or reset password" and enter this email to set your password.'
	}),
	loginRequestDeclined: (reason) => declined('Your login request was not approved', reason),
	preachingMoved: (before, after) => `Previously: ${before}\nNow: ${after}`,
	lines: {
		booking_confirmed: ({ event }) => ({ title: `Booking confirmed: ${event}`, detail: null }),
		booking_offer: ({ event, holdUntil, timezone }, now) => ({
			title: `A place is free: ${event}`,
			detail:
				now < new Date(holdUntil)
					? `Complete it before ${formatWhen(holdUntil, timezone, 'en')}.`
					: null
		}),
		preaching_scheduled: (data) => ({
			title: 'You are scheduled to preach',
			detail:
				data.count > 1
					? `${data.count} services, starting ${formatWhen(data.startsAt, data.timezone, 'en')}`
					: preachingSpot(data, 'en')
		}),
		preaching_changed: (data) => ({
			title: 'Your preaching schedule changed',
			detail: preachingMove(data, 'en')
		}),
		preaching_removed: (data) => ({
			title: 'You are no longer scheduled to preach',
			detail: preachingSpot(data, 'en')
		}),
		addition_approved: ({ name }) => ({
			title: `Adding a family member was approved: ${name}`,
			detail: null
		}),
		addition_declined: ({ name, reason }) => ({
			title: `Adding a family member was declined: ${name}`,
			detail: `Reason: ${reason}`
		})
	}
};
