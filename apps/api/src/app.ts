import {
	bookingRoutes,
	guestBookingRoutes,
	staffBookingRoutes
} from './modules/event/booking/routes';
import { Elysia } from 'elysia';
import { errorPlugin } from './http/error-plugin';
import { announcementRoutes } from './modules/announcement/routes';
import { attendanceRoutes } from './modules/attendance/routes';
import {
	eventCoverRoutes,
	photoRoutes,
	publicPhotoRoutes,
	receiptRoutes
} from './modules/attachment/routes';
import { authRoutes } from './modules/auth/routes';
import { branchRoutes } from './modules/branch/routes';
import { bulletinRoutes } from './modules/bulletin/routes';
import { eventRoutes } from './modules/event/setup/routes';
import { eventPartsRoutes } from './modules/event/setup/parts-routes';
import { publicEventRoutes } from './modules/event/setup/public-routes';
import { financeRoutes } from './modules/finance/routes';
import { locationRoutes } from './modules/location/routes';
import { loginRequestRoutes } from './modules/login-request/routes';
import { memberRoutes } from './modules/member/routes';
import { notificationRoutes } from './modules/notification/routes';
import { counterRoutes, paymentRoutes } from './modules/payment/routes';
import { personRoutes } from './modules/person/routes';
import { registerRoutes } from './modules/registration/public-routes';
import { registrationRoutes } from './modules/registration/routes';
import { scheduleRoutes } from './modules/schedule/routes';
import { settingsRoutes } from './modules/settings/routes';
import { staffRoutes, usherStaffRoutes } from './modules/staff/routes';

export function createApp() {
	return new Elysia({ prefix: '/api' })
		.use(errorPlugin)
		.get('/health', () => ({ ok: true }))
		.use(authRoutes)
		.use(branchRoutes)
		.use(locationRoutes)
		.use(loginRequestRoutes)
		.use(memberRoutes)
		.use(notificationRoutes)
		.use(personRoutes)
		.use(registerRoutes)
		.use(registrationRoutes)
		.use(staffRoutes)
		.use(usherStaffRoutes)
		.use(settingsRoutes)
		.use(financeRoutes)
		.use(receiptRoutes)
		.use(scheduleRoutes)
		.use(attendanceRoutes)
		.use(announcementRoutes)
		.use(bulletinRoutes)
		.use(eventRoutes)
		.use(bookingRoutes)
		.use(staffBookingRoutes)
		.use(guestBookingRoutes)
		.use(paymentRoutes)
		.use(counterRoutes)
		.use(eventPartsRoutes)
		.use(publicEventRoutes)
		.use(photoRoutes)
		.use(eventCoverRoutes)
		.use(publicPhotoRoutes);
}
