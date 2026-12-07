import { apiPort, branchEmail, email, password } from './auth-account';

const target = new URL(Bun.env.TEST_DATABASE_URL ?? '');
if (
	Bun.env.NODE_ENV !== 'test' ||
	target.hostname !== '127.0.0.1' ||
	target.pathname !== '/churchapp_test' ||
	target.search ||
	Bun.env.MAIL_TRANSPORT !== 'log'
)
	throw new Error('Auth e2e requires local churchapp_test and log mail');

const { resetDb } = await import('../../../api/src/db/test-setup');
await resetDb();
const { db } = await import('../../../api/src/db/client');
const { insertBranchFamilies, insertSeedStaff } =
	await import('../../../api/scripts/seed-repository');
const passwordHash = await Bun.password.hash(password, 'argon2id');
await db.transaction(async (tx) => {
	const address = { addressLine: '1 Test Street', city: 'Jakarta' };
	const branch = { ...address, timezone: 'Asia/Jakarta' };
	const head = { ...address, birthDate: '1980-01-01', householdRelation: 'head' as const };
	const [person] = await insertBranchFamilies(tx, { ...branch, code: 'JKT', name: 'Test branch' }, [
		[{ ...head, fullName: 'Test staff', sex: 'female' }]
	]);
	const [admin] = await insertBranchFamilies(
		tx,
		{ ...branch, code: 'SBY', name: 'Second branch' },
		[[{ ...head, fullName: 'Branch staff', sex: 'male' }]]
	);
	await insertSeedStaff(tx, [
		{ personId: person.id, email, passwordHash, role: 'superadmin', branchId: null },
		{
			personId: admin.id,
			email: branchEmail,
			passwordHash,
			role: 'branch_admin',
			branchId: admin.homeBranchId
		}
	]);
});
const { createApp } = await import('../../../api/src/app');
createApp().listen({ hostname: '127.0.0.1', port: apiPort });
console.log('ready');
