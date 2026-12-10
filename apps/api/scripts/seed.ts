import { randomBytes } from 'node:crypto';
import { normalizeEmail, type PersonInput } from '@grii/shared';
import { hashPassword } from '../src/modules/auth/password-hash';

if (Bun.env.NODE_ENV === 'production')
	throw new Error('The development seed is disabled in production.');
const target = Bun.env.DATABASE_URL ? new URL(Bun.env.DATABASE_URL) : undefined;
// Postgres.js also accepts a database override in the connection query string.
if (
	Bun.env.NODE_ENV === 'test' ||
	target?.pathname !== '/churchapp_dev' ||
	target.searchParams.has('database')
)
	throw new Error('The seed requires DATABASE_URL to name churchapp_dev in development.');

const { db } = await import('../src/db/client');
const { inTransaction } = await import('../src/modules/branch/repository');
const { sealIdentity } = await import('../src/modules/person/identity');
const { insertBranchFamilies, insertSeedStaff } = await import('./seed-repository');

let nikCount = 0;
function person(
	fullName: string,
	sex: PersonInput['sex'],
	birthDate: string,
	householdRelation: PersonInput['householdRelation'] = 'head',
	email: string | null = null
) {
	nikCount += 1;
	const identityNumber = '3174' + String(nikCount).padStart(12, '0');
	return {
		fullName,
		sex,
		birthDate,
		householdRelation,
		email,
		identityType: 'nik' as const,
		...sealIdentity('nik', identityNumber)
	};
}

const placeCodes = { jakarta: ['31', '31.71'], surabaya: ['35', '35.78'] } as const;

function family(
	city: keyof typeof placeCodes,
	addressLine: string,
	...members: ReturnType<typeof person>[]
) {
	const [provinceCode, cityCode] = placeCodes[city];
	return members.map((member) => ({ ...member, provinceCode, cityCode, addressLine }));
}

const staff = [
	{ email: 'superadmin@example.test', role: 'superadmin' },
	{ email: 'jkt.admin@example.test', role: 'branch_admin' },
	{ email: 'sby.admin@example.test', role: 'branch_admin' }
] as const;
const superadmin = person('Lydia Tan', 'female', '1981-04-12', 'head', staff[0].email);
const jakartaAdmin = person('Daniel Lim', 'male', '1987-09-24', 'head', staff[1].email);
const surabayaAdmin = person('Grace Santoso', 'female', '1983-06-17', 'head', staff[2].email);
const members = [superadmin, jakartaAdmin, surabayaAdmin];

const jakarta = {
	branch: {
		code: 'JKT',
		name: 'GRII Pusat',
		city: 'Jakarta',
		addressLine: '1 Central Street',
		timezone: 'Asia/Jakarta'
	},
	families: [
		family(
			'jakarta',
			'12 Park Road',
			superadmin,
			person('Clara Tan', 'female', '2013-07-06', 'child')
		),
		family('jakarta', '18 Garden Lane', jakartaAdmin),
		family('jakarta', '9 Lake Road', person('Peter Wijaya', 'male', '1978-02-16'))
	]
};
const surabaya = {
	branch: {
		code: 'SBY',
		name: 'GRII Surabaya',
		city: 'Surabaya',
		addressLine: '2 East Street',
		timezone: 'Asia/Jakarta'
	},
	families: [
		family(
			'surabaya',
			'11 Orchard Road',
			surabayaAdmin,
			person('James Santoso', 'male', '1982-10-08', 'spouse')
		),
		family('surabaya', '7 River Lane', person('Ruth Chen', 'female', '1991-03-19')),
		family('surabaya', '20 Hill Road', person('David Halim', 'male', '1976-11-21'))
	]
};

async function seed() {
	const logins = await Promise.all(
		staff.map(async ({ email, role }, i) => {
			const member = members[i];
			const password = randomBytes(24).toString('base64url');
			return {
				fullName: member.fullName,
				email: normalizeEmail(email),
				role,
				password,
				passwordHash: await hashPassword(password)
			};
		})
	);
	await inTransaction(async (tx) => {
		const residents = [
			...(await insertBranchFamilies(tx, jakarta.branch, jakarta.families)),
			...(await insertBranchFamilies(tx, surabaya.branch, surabaya.families))
		];
		await insertSeedStaff(
			tx,
			logins.map(({ fullName, role, email, passwordHash }) => {
				const member = residents.find((row) => row.fullName === fullName);
				if (!member) throw new Error(`Missing seed person: ${fullName}`);
				return {
					personId: member.id,
					role,
					branchId: role === 'superadmin' ? null : member.homeBranchId,
					email,
					passwordHash
				};
			})
		);
	});
	for (const { email, password } of logins) console.log(`${email} ${password}`);
}

try {
	await seed();
} finally {
	await db.$client.end();
}
