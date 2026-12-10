import { z } from 'zod';
import { loginInput } from './auth';
import { branchListQuery, branchParams } from './branch';

export const staffListQuery = branchListQuery;
export const staffRoleParams = branchParams;
export const grantRoleInput = z
	.object(
		{
			personId: z.uuid('error_invalid'),
			email: loginInput.shape.email,
			role: z.enum(['superadmin', 'branch_admin', 'pastor', 'usher'], 'error_invalid'),
			branchId: z.uuid('error_invalid').nullable()
		},
		'error_invalid'
	)
	.refine(({ role, branchId }) => (role !== 'superadmin') === (branchId !== null), {
		path: ['branchId'],
		message: 'error_invalid'
	});

export type GrantRoleInput = z.output<typeof grantRoleInput>;
