import {
	attendancePeopleInput,
	branchParams,
	doorSearchQuery,
	expectedWalkInsInput,
	staffListQuery,
	undoCheckInInput
} from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../../http/actor-plugin';
import { attendanceSearch, setExpectedWalkIns, staffCheckIn, staffUndo } from './corrections';
import { attendanceNames, serviceAttendance } from './service';

export const attendanceReportRoutes = new Elysia({
	name: 'attendance-report',
	prefix: '/services/:id'
})
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.onBeforeHandle(({ set }) => {
		set.headers['Cache-Control'] = 'private, no-store';
	})
	.get('/attendance', ({ actor, params }) => serviceAttendance(actor, params.id), {
		params: branchParams
	})
	.get(
		'/attendance/people',
		({ actor, params, query }) => attendanceNames(actor, params.id, query.cursor, query.limit),
		{
			params: branchParams,
			query: staffListQuery
		}
	)
	.get(
		'/attendance/search',
		({ actor, params, query }) => attendanceSearch(actor, params.id, query),
		{
			params: branchParams,
			query: doorSearchQuery.omit({ serviceId: true })
		}
	)
	.post(
		'/attendance',
		({ actor, params, body }) => staffCheckIn(actor, { serviceId: params.id, ...body }),
		{
			params: branchParams,
			body: attendancePeopleInput.omit({ serviceId: true })
		}
	)
	.delete(
		'/attendance',
		({ actor, params, body }) => staffUndo(actor, { serviceId: params.id, ...body }),
		{
			params: branchParams,
			body: undoCheckInInput.omit({ serviceId: true })
		}
	)
	.put(
		'/expected-walk-ins',
		({ actor, params, body }) => setExpectedWalkIns(actor, params.id, body.count),
		{
			params: branchParams,
			body: expectedWalkInsInput
		}
	);
