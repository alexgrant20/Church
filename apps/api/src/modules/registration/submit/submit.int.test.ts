import { beforeEach, expect, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { auditLogs, registrations } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { NotFoundError, TooManyRequestsError, UnauthorizedError } from '../../../errors';
import { seedHousehold, signIn, callerAt } from '../../person/test-fixtures';
import { rotateLink } from '../link/service';
import { linkToken, member, registrant, verifiedChallenge } from '../test-fixtures';
import { submitRegistration } from './service';

beforeEach(resetDb);

test('a submission stores the verified email for the registrant', async () => {
	const { actor, branchId } = await signIn();
	const token = await linkToken(actor, branchId);
	const challenge = await verifiedChallenge('Cesil@Gmail.com');
	const people = [registrant({ email: 'typed@other.id' }), member()];
	const { id } = await submitRegistration(token, challenge, { people }, callerAt('10.9.0.1'));
	const [row] = await db.select().from(registrations);
	expect(row).toMatchObject({
		id,
		branchId,
		kind: 'household',
		status: 'pending',
		contactEmail: 'cesil@gmail.com'
	});
	expect(row.payload.people.find((p) => p.isRegistrant)!.email).toBe('cesil@gmail.com');
	const logs = await db
		.select()
		.from(auditLogs)
		.where(eq(auditLogs.action, 'registration.submitted'));
	expect(logs).toMatchObject([{ entityId: id, actorPersonId: null, diff: {} }]);
});

test('the raw registration payload contains a seal and no full identity number', async () => {
	const { actor, branchId } = await signIn();
	const token = await linkToken(actor, branchId);
	const challenge = await verifiedChallenge('sealed@example.test');
	const person = registrant({ identityNumber: '3174 0101 0101 0001' });
	const { id } = await submitRegistration(
		token,
		challenge,
		{ people: [person] },
		callerAt('10.9.0.7')
	);
	const [row] = await db.execute<{ raw: string }>(
		sql`select payload::text as raw from registrations where id = ${id}`
	);
	expect(row.raw).not.toContain('3174010101010001');
	expect(row.raw).not.toContain('3174 0101 0101 0001');
	expect(JSON.parse(row.raw).people[0]).toMatchObject({
		identity: {
			type: 'nik',
			cipher: expect.stringMatching(/^[a-z0-9+/]+=*$/i),
			hash: expect.stringMatching(/^[a-f0-9]{64}$/),
			masked: '••••••••••••0001'
		}
	});
});

test('a challenge for another purpose cannot submit', async () => {
	const { actor, branchId } = await signIn();
	const token = await linkToken(actor, branchId);
	const challenge = await verifiedChallenge('a@x.id', 'login_request');
	await expect(
		submitRegistration(token, challenge, { people: [registrant()] }, callerAt('10.9.0.2'))
	).rejects.toBeInstanceOf(UnauthorizedError);
});

test('an identity number already in the register is accepted without a hint', async () => {
	const { actor, branchId } = await signIn();
	const person = registrant();
	await seedHousehold(branchId, [{ identityType: 'nik', identityNumber: person.identityNumber }]);
	const token = await linkToken(actor, branchId);
	const challenge = await verifiedChallenge('a@x.id');
	expect(
		await submitRegistration(token, challenge, { people: [person] }, callerAt('10.9.0.3'))
	).toHaveProperty('id');
});

test('a rotated link cannot submit', async () => {
	const { actor, branchId } = await signIn();
	const token = await linkToken(actor, branchId);
	const challenge = await verifiedChallenge('a@x.id');
	await rotateLink(actor, branchId);
	await expect(
		submitRegistration(token, challenge, { people: [registrant()] }, callerAt('10.9.0.4'))
	).rejects.toBeInstanceOf(NotFoundError);
});

test('the sixth submission from one address within an hour is refused', async () => {
	const { actor, branchId } = await signIn();
	const token = await linkToken(actor, branchId);
	for (let i = 0; i < 5; i++) {
		const challenge = await verifiedChallenge(`p${i}@x.id`);
		await submitRegistration(token, challenge, { people: [registrant()] }, callerAt('10.9.0.5'));
	}
	const challenge = await verifiedChallenge('p5@x.id');
	await expect(
		submitRegistration(token, challenge, { people: [registrant()] }, callerAt('10.9.0.5'))
	).rejects.toBeInstanceOf(TooManyRequestsError);
});

test('the verified email may not repeat another listed person’s email', async () => {
	const { actor, branchId } = await signIn();
	const token = await linkToken(actor, branchId);
	const challenge = await verifiedChallenge('same@x.id');
	const people = [registrant(), member({ email: 'same@x.id' })];
	await expect(
		submitRegistration(token, challenge, { people }, callerAt('10.9.0.6'))
	).rejects.toMatchObject({
		issues: [expect.objectContaining({ path: ['people', 1, 'email'] })]
	});
});
