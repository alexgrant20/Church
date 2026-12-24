import {
	declineInput,
	loginRequestInput,
	normalizeEmail,
	personParams,
	registrationListQuery,
	type Locale
} from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import type { Caller } from '../../http/caller';
import { ensureAccount, inviteToSetPassword, isEmailFree } from '../account/service';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { textsFor } from '../notification/texts';
import { enqueueMail } from '../outbox/service';
import { assertMayChangeLogin, givePersonEmail } from '../person/service';
import { consumeVerifiedEmail, hitIpLimit, requestEmailCode } from '../registration/code/service';
import type { Actor } from '../scope/actor';
import {
	countPendingLoginRequests,
	findLoginTarget,
	insertLoginRequest,
	lockLoginRequest,
	loginRequestPage,
	markLoginDecided
} from './repository';

export function requestLoginCode(rawEmail: string, caller: Caller) {
	return requestEmailCode('login_request', normalizeEmail(rawEmail), caller, isEmailFree);
}

// Same reply whether or not anything matched, so the form reveals no one.
export async function submitLoginRequest(
	challengeToken: string,
	input: unknown,
	{ ip, locale }: Caller
) {
	const { memberId, birthDate } = loginRequestInput.parse(input);
	await inTransaction(async (tx) => {
		await hitIpLimit(tx, ip, 'submit');
		const email = await consumeVerifiedEmail(tx, challengeToken, 'login_request');
		const person = await findLoginTarget(tx, memberId, birthDate);
		if (!person || !(await isEmailFree(email))) return;
		const request = await insertLoginRequest(tx, {
			personId: person.id,
			branchId: person.homeBranchId,
			email,
			locale
		});
		if (!request) return;
		await recordAudit(tx, {
			actorPersonId: null,
			action: 'login_request.submitted',
			entityType: 'login_request',
			entityId: request.id,
			branchId: person.homeBranchId,
			diff: {}
		});
	});
}

export function listLoginRequests(actor: Actor, query: unknown) {
	return loginRequestPage(actor, registrationListQuery.parse(query));
}

export function countLoginRequests(actor: Actor, branchId?: string) {
	return countPendingLoginRequests(actor, branchId);
}

async function lockPending(tx: Tx, actor: Actor, id: string) {
	personParams.parse({ id });
	const request = await lockLoginRequest(tx, actor, id);
	if (!request) throw new NotFoundError();
	if (request.status !== 'pending') throw new ConflictError();
	return request;
}

function audit(tx: Tx, actor: Actor, id: string, branchId: string, action: string, after: object) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		action,
		entityType: 'login_request',
		entityId: id,
		branchId,
		diff: diffChanges({ status: 'pending' }, { ...after })
	});
}

export async function approveLoginRequest(actor: Actor, id: string) {
	const unavailable = () => new ConflictError('error_email_unavailable');
	try {
		await inTransaction(async (tx) => {
			const request = await lockPending(tx, actor, id);
			if (request.personDeletedAt) throw new ConflictError();
			if (request.personEmail || !(await isEmailFree(request.email))) throw unavailable();
			await assertMayChangeLogin(actor, request.personId, 'email', tx);
			const person = { id: request.personId, homeBranchId: request.homeBranchId, email: null };
			await givePersonEmail(tx, actor.personId, person, request.email);
			await ensureAccount(tx, actor.personId, { ...person, email: request.email }, request.locale);
			await markLoginDecided(tx, id, { status: 'approved', decidedByPersonId: actor.personId });
			await audit(tx, actor, id, request.branchId, 'login_request.approved', {
				status: 'approved'
			});
			await inviteToSetPassword(tx, request.email, request.locale);
		});
	} catch (error) {
		// The unique index catches an address taken a moment ago.
		if (error instanceof ValidationError && error.fields.email) throw unavailable();
		throw error;
	}
}

export async function declineLoginRequest(actor: Actor, id: string, input: unknown) {
	const { reason } = declineInput.parse(input);
	await inTransaction(async (tx) => {
		const request = await lockPending(tx, actor, id);
		await markLoginDecided(tx, id, {
			status: 'declined',
			decidedByPersonId: actor.personId,
			declineReason: reason
		});
		await audit(tx, actor, id, request.branchId, 'login_request.declined', {
			status: 'declined',
			declineReason: reason
		});
		await enqueueMail(tx, [
			{ toEmail: request.email, ...textsFor(request.locale).loginRequestDeclined(reason) }
		]);
	});
}
