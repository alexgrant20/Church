import { inTransaction, type Tx } from '../../../db/client';
import { newToken, tokenHash } from '../identifier';
import { findActorBySession } from '../repository';
import {
	deletePersonSessions,
	deleteSession,
	findSession,
	insertSession,
	renewSession
} from './session-repository';

const hour = 3_600_000;
export const sessionLifetimeSeconds = (12 * hour) / 1000;

export async function createSession(tx: Tx, personId: string) {
	const token = newToken();
	await insertSession(tx, {
		id: tokenHash(token),
		personId,
		expiresAt: new Date(Date.now() + 12 * hour)
	});
	return token;
}

export async function readSession(token: string) {
	const id = tokenHash(token);
	const now = new Date();
	const row = await findSession(id, now);
	if (!row) return null;
	const due = new Date(now.getTime() + 11 * hour);
	if (row.expiresAt > due) return { personId: row.personId };
	const renewed = await inTransaction((tx) =>
		renewSession(tx, id, due, now, new Date(now.getTime() + 12 * hour))
	);
	if (renewed) return { personId: renewed.personId, renewed: true };
	// A concurrent request may have renewed or revoked this session.
	const current = await findSession(id, new Date());
	return current ? { personId: current.personId } : null;
}

export async function sessionActor(token: string) {
	const now = new Date();
	const rows = await findActorBySession(tokenHash(token), now);
	if (!rows.length) return null;
	const session =
		rows[0].expiresAt <= new Date(+now + 11 * hour) ? await readSession(token) : { renewed: false };
	if (!session) return null;

	return {
		actor: {
			personId: rows[0].personId,
			fullName: rows[0].fullName,
			homeBranchCode: rows[0].homeBranchCode,
			homeBranchName: rows[0].homeBranchName,
			locale: rows[0].locale,
			roles: rows.flatMap(({ role, branchId, branchName, branchTimezone }) =>
				role && (!branchId || branchName) ? [{ role, branchId, branchName, branchTimezone }] : []
			)
		},
		renewed: session.renewed
	};
}

export function endSession(token: string) {
	return inTransaction((tx) => deleteSession(tx, tokenHash(token)));
}

export function endAllSessions(tx: Tx, personIds: string | string[]) {
	return deletePersonSessions(tx, [personIds].flat());
}
