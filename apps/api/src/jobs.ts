import { checkCounters, runHoldsAndOffers } from './modules/event/waitlist/job';
import { purgeAuthData } from './modules/auth/repository';
import { purgeNotifications } from './modules/notification/repository';
import { purgeSentMail } from './modules/outbox/repository';
import { deliverDue } from './modules/outbox/service';
import { purgeCodes } from './modules/registration/code/repository';

import { ensureDrafts } from './modules/schedule/template/service';

const minute = 60 * 1000;
const day = 24 * 60 * minute;

async function purge() {
	const now = new Date();
	try {
		await purgeAuthData(now, new Date(now.getTime() - day));
		await purgeCodes(new Date(now.getTime() - day));
		await purgeSentMail(new Date(now.getTime() - 30 * day));
		await purgeNotifications(new Date(now.getTime() - 90 * day));
	} catch (error) {
		console.error('Daily data purge failed', error);
	}
	try {
		await ensureDrafts();
	} catch (error) {
		console.error('Service draft run failed', error);
	}
}

let bookingTickRunning = false;
async function bookingTick() {
	if (bookingTickRunning) return;
	bookingTickRunning = true;
	try {
		await runHoldsAndOffers(new Date());
	} catch (error) {
		console.error('Booking hold expiry failed', error);
	} finally {
		bookingTickRunning = false;
	}
}

async function reconcileBookings() {
	try {
		await checkCounters();
	} catch (error) {
		console.error('Booking counter check failed', error);
	}
}

async function deliver() {
	try {
		await deliverDue(new Date());
	} catch (error) {
		console.error('Email outbox run failed', error);
	}
}

export async function startJobs() {
	await purge();
	setInterval(deliver, minute).unref();
	setInterval(bookingTick, minute).unref();
	setInterval(reconcileBookings, day).unref();
	return setInterval(purge, day).unref();
}
