import { z } from 'zod';

const id = z.uuid('error_invalid');
export const attendancePeopleInput = z.object({
	serviceId: id,
	personIds: z.array(id, 'error_invalid').min(1, 'error_required')
});

export const checkInInput = attendancePeopleInput.extend({
	method: z.enum(['home', 'check_in_page'], 'error_invalid')
});

export const doorFamilyInput = z.object({ serviceId: id, householdId: id });
export const preCheckInInput = z.object({ personIds: z.array(id, 'error_invalid') });
export const undoCheckInInput = z.object({ serviceId: id, personId: id });
export const eventCheckInInput = z.object({
	sessionId: id,
	bookingPersonIds: z.array(id, 'error_invalid').min(1, 'error_required').max(100, 'error_too_many')
});
export const walkInInput = z.object({
	delta: z.union([z.literal(1), z.literal(-1)], 'error_invalid')
});
export const expectedWalkInsInput = z.object({
	count: z
		.number('error_invalid')
		.int('error_invalid')
		.min(0, 'error_invalid')
		.max(2_147_483_647, 'error_invalid')
});
export const doorSearchQuery = z.object({
	serviceId: id,
	q: z
		.string('error_invalid')
		.trim()
		.max(255, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid'),
	cursor: z.base64url('error_invalid').max(1500, 'error_invalid').optional()
});

export type CheckInPerson = {
	personId: string;
	fullName: string;
	nickname: string | null;
	memberId: string;
	homeBranchName: string;
	householdId: string;
	householdName: string | null;
	householdSize: number;
	age: number;
	checkedIn: boolean;
};

export type OpenService = {
	id: string;
	name: string;
	startsAt: string;
	endsAt: string;
	branchName: string;
	timezone: string;
	opensAt: string;
	closesAt: string;
};

export type MemberServiceCheckIn = {
	service: Omit<OpenService, 'opensAt' | 'closesAt'>;
	opensAt: string;
	closesAt: string;
	open: boolean;
	household: { personId: string; fullName: string; nickname: string | null; checkedIn: boolean }[];
	preCheckIn: { on: boolean; open: boolean; closesAt: string | null; picked: string[] };
};
