import { purgeAuthData } from './modules/auth/repository';

const day = 24 * 60 * 60 * 1000;

async function purge() {
	const now = new Date();
	try {
		await purgeAuthData(now, new Date(now.getTime() - day));
	} catch (error) {
		console.error('Daily auth data purge failed', error);
	}
}

export async function startJobs() {
	await purge();
	return setInterval(purge, day).unref();
}
