import type { Texts } from './index';

const lasts = 'It expires in 5 minutes.';

const declined = (subject: string, reason: string) => ({
	subject,
	body: `${subject}.\nReason: ${reason}`
});

export const en: Texts = {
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
	loginRequestDeclined: (reason) => declined('Your login request was not approved', reason)
};
