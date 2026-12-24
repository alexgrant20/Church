import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, people, roleAssignments } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import {
	ForbiddenError,
	TooManyRequestsError,
	UnauthorizedError,
	ValidationError
} from '../../errors';
import * as mail from '../mail/send';
import { seedHousehold, signIn, callerAt } from '../person/test-fixtures';
import { nextIp } from '../registration/test-fixtures';
import { confirmEmailChange, requestEmailChange } from './email-service';
import { seedFamily } from './test-fixtures';

beforeEach(resetDb);

async function ask(
	actor: Parameters<typeof requestEmailChange>[0],
	personId: string,
	email: string
) {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const { challengeToken } = await requestEmailChange(actor, personId, email, callerAt(nextIp()));
	return {
		challengeToken,
		sent: sent.mock.calls,
		code: sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0] ?? ''
	};
}

test('a parent sets a child email with a code sent to that address', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const { challengeToken, sent, code } = await ask(as('Parent'), byName.Child.id, 'Child@Mail.id');
	expect(sent.map((call) => call[0])).toEqual(['child@mail.id']);
	await confirmEmailChange(as('Parent'), byName.Child.id, challengeToken, code);
	const [child] = await db.select().from(people).where(eq(people.id, byName.Child.id));
	expect(child.email).toBe('child@mail.id');
	expect(await db.$count(accounts, eq(accounts.personId, child.id))).toBe(1);
});

test('a taken address is refused at once, with no code', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	await seedHousehold(branchId, [{ email: 'taken@mail.id' }]);
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	await expect(
		requestEmailChange(as('Parent'), byName.Child.id, 'taken@mail.id', callerAt(nextIp()))
	).rejects.toMatchObject({
		fields: { email: 'error_email_unavailable' }
	});
	expect(sent).not.toHaveBeenCalled();
});

test('a code for one person does not set another person', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const { challengeToken, code } = await ask(as('Parent'), byName.Child.id, 'kid@mail.id');
	await expect(
		confirmEmailChange(as('Parent'), byName.Toddler.id, challengeToken, code)
	).rejects.toBeInstanceOf(UnauthorizedError);
});

test('an address taken between request and confirm is refused', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const { challengeToken, code } = await ask(as('Parent'), byName.Child.id, 'race@mail.id');
	await seedHousehold(branchId, [{ email: 'race@mail.id' }]);
	const result = confirmEmailChange(as('Parent'), byName.Child.id, challengeToken, code);
	await expect(result).rejects.toBeInstanceOf(ValidationError);
	await expect(result).rejects.toMatchObject({ fields: { email: 'error_email_unavailable' } });
});

test('a child cannot change a parent email', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	await expect(
		requestEmailChange(as('Child'), byName.Parent.id, 'p@mail.id', callerAt(nextIp()))
	).rejects.toMatchObject({
		constructor: { name: 'ForbiddenError' }
	});
});

test('looking up taken addresses counts toward the per-IP code limit', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	await seedHousehold(branchId, [{ email: 'taken@mail.id' }]);
	const ip = nextIp();
	for (let i = 0; i < 10; i++)
		await expect(
			requestEmailChange(as('Parent'), byName.Child.id, 'taken@mail.id', callerAt(ip))
		).rejects.toBeInstanceOf(ValidationError);
	await expect(
		requestEmailChange(as('Parent'), byName.Child.id, 'taken@mail.id', callerAt(ip))
	).rejects.toBeInstanceOf(TooManyRequestsError);
});

test('a parent cannot take over the email of a child who holds a role', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const { challengeToken, code } = await ask(as('Parent'), byName.Teen.id, 'teen@mail.id');
	const role = { personId: byName.Teen.id, role: 'usher' as const, branchId };
	await db.insert(roleAssignments).values(role);
	await expect(ask(as('Parent'), byName.Teen.id, 'other@mail.id')).rejects.toBeInstanceOf(
		ForbiddenError
	);
	await expect(
		confirmEmailChange(as('Parent'), byName.Teen.id, challengeToken, code)
	).rejects.toBeInstanceOf(ForbiddenError);
	const own = await ask(as('Teen'), byName.Teen.id, 'own@mail.id');
	await confirmEmailChange(as('Teen'), byName.Teen.id, own.challengeToken, own.code);
	const [teen] = await db.select().from(people).where(eq(people.id, byName.Teen.id));
	expect(teen.email).toBe('own@mail.id');
});
