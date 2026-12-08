import { spyOn } from 'bun:test';
import { db } from '../../db/client';
import { accounts, branches, households, people, roleAssignments } from '../../db/schema';
import { withTestApp } from '../../db/test-setup';

export const email = 'budi@mail.com';
export const password = 'staff test password';
const passwordHash = Bun.password.hash(password, 'argon2id');

export async function seedStaff() {
	const [branch] = await db
		.insert(branches)
		.values({
			code: 'JKT',
			name: 'Central',
			addressLine: 'Main Street',
			city: 'Jakarta',
			timezone: 'Asia/Jakarta'
		})
		.returning({ id: branches.id });
	const [household] = await db.insert(households).values({}).returning({ id: households.id });
	const [person] = await db
		.insert(people)
		.values({
			fullName: 'Budi',
			sex: 'male',
			birthDate: '1980-01-01',
			addressLine: 'Main Street',
			email,
			provinceCode: '31',
			cityCode: '31.71',
			homeBranchId: branch.id,
			householdId: household.id,
			householdRelation: 'head'
		})
		.returning({ id: people.id });
	await db.insert(accounts).values({
		personId: person.id,
		passwordHash: await passwordHash,
		passwordSetAt: new Date()
	});
	await db
		.insert(roleAssignments)
		.values({ personId: person.id, role: 'branch_admin', branchId: branch.id });
	return { personId: person.id, branchId: branch.id };
}

export async function request(path: string, body?: unknown, cookie = '') {
	const app = await withTestApp();
	return app.handle(
		new Request('http://localhost/api/auth/' + path, {
			method: body === undefined ? 'GET' : 'POST',
			headers: { 'content-type': 'application/json', cookie },
			body: JSON.stringify(body)
		})
	);
}

export function responseCookie(response: Response, name: string) {
	const header = response.headers.getSetCookie().find((line) => line.startsWith(name + '='));
	if (!header) throw new Error('Expected ' + name + ' cookie');
	return { header, cookie: header.split(';')[0] };
}

export async function beginLogin() {
	const mail = await import('../mail/send');
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const response = await request('login', { email: ' Budi@Mail.COM ', password });
	const message = sent.mock.calls[0];
	const code = message?.[2].match(/\b\d{6}\b/)?.[0];
	if (!code || message[0] !== email)
		throw new Error('Expected a login code sent to the staff email');
	return { ...responseCookie(response, 'grii_challenge'), code, response };
}
