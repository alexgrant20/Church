import type { Texts } from './index';

const lasts = 'It expires in 5 minutes.';

export const en: Texts = {
	signInCode: (code) => ({
		subject: 'GRII sign-in code',
		body: `Your sign-in code is ${code}. ${lasts}`
	}),
	passwordCode: (code) => ({
		subject: 'GRII password code',
		body: `Your password code is ${code}. ${lasts}`
	}),
	emailCode: (code) => ({ subject: 'GRII email code', body: `Your code is ${code}. ${lasts}` })
};
