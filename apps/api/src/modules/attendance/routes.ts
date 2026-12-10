import { Elysia } from 'elysia';
import { memberCheckInRoutes } from './check-in/routes';
import { doorRoutes } from './door/routes';
import { eventDoorRoutes } from './door/event-routes';
import { attendanceReportRoutes } from './report/routes';

export const attendanceRoutes = new Elysia({ name: 'attendance' })
	.use(memberCheckInRoutes)
	.use(doorRoutes)
	.use(eventDoorRoutes)
	.use(attendanceReportRoutes);
