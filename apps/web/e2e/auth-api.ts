import { apiPort, email, password } from './auth-account';

const target = new URL(Bun.env.TEST_DATABASE_URL ?? '');
if (
	Bun.env.NODE_ENV !== 'test' ||
	target.hostname !== '127.0.0.1' ||
	target.pathname !== '/churchapp_test' ||
	target.search ||
	Bun.env.MAIL_TRANSPORT !== 'log'
)
	throw new Error('Auth e2e requires local churchapp_test and log mail');

const { resetDb } = await import('../../api/src/db/test-setup');
await resetDb();
const { db } = await import('../../api/src/db/client');
const { insertBranchFamilies, insertSeedStaff } = await import('../../api/scripts/seed-repository');
const passwordHash = await Bun.password.hash(password, 'argon2id');
await db.transaction(async (tx) => {
	const address = { addressLine: '1 Test Street', city: 'Jakarta' };
	const [person] = await insertBranchFamilies(
		tx,
		{
			...address,
			code: 'JKT',
			name: 'Test branch',
			timezone: 'Asia/Jakarta'
		},
		[
			[
				{
					...address,
					fullName: 'Test staff',
					birthDate: '1980-01-01',
					sex: 'female',
					householdRelation: 'head'
				}
			]
		]
	);
	await insertSeedStaff(tx, [
		{ personId: person.id, email, passwordHash, role: 'superadmin', branchId: null }
	]);
});
const { createApp } = await import('../../api/src/app');
createApp().listen({ hostname: '127.0.0.1', port: apiPort });
console.log('ready');
