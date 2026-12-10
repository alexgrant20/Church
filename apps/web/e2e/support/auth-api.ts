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
const nikOf = (n: number) => ({
	identityType: 'nik' as const,
	identityNumber: '3171' + String(n).padStart(12, '0')
});
const passwordHash = await Bun.password.hash(password, 'argon2id');
await db.transaction(async (tx) => {
	const branch = { addressLine: '1 Test Street', city: 'Jakarta', timezone: 'Asia/Jakarta' };
	const head = {
		addressLine: '1 Test Street',
		provinceCode: '31',
		cityCode: '31.71',
		birthDate: '1980-01-01',
		householdRelation: 'head' as const
	};
	const [person] = await insertBranchFamilies(tx, { ...branch, code: 'JKT', name: 'Test branch' }, [
		[{ ...head, fullName: 'Test staff', sex: 'female', email, ...nikOf(1) }]
	]);
	const [admin] = await insertBranchFamilies(
		tx,
		{ ...branch, code: 'SBY', name: 'Second branch' },
		[[{ ...head, fullName: 'Branch staff', sex: 'male', email: branchEmail, ...nikOf(2) }]]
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
const { testHooks, drainTestMail } = await import('./test-hooks');
const app = createApp();
testHooks(app).listen({ hostname: '127.0.0.1', port: apiPort });
await drainTestMail();
console.log('ready');
