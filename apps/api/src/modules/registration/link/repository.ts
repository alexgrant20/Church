import { and, eq, isNull } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { branches, registrationLinks } from '../../../db/schema';

const linkFields = {
	id: registrationLinks.id,
	token: registrationLinks.token,
	createdAt: registrationLinks.createdAt
};

export async function findLiveLink(tx: Tx, branchId: string) {
	const [row] = await tx
		.select(linkFields)
		.from(registrationLinks)
		.where(and(eq(registrationLinks.branchId, branchId), isNull(registrationLinks.revokedAt)));
	return row;
}

export async function insertLink(
	tx: Tx,
	values: { branchId: string; token: string; createdByPersonId: string }
) {
	const [row] = await tx
		.insert(registrationLinks)
		.values(values)
		.onConflictDoNothing()
		.returning(linkFields);
	return row;
}

export async function revokeLiveLink(tx: Tx, branchId: string) {
	await tx
		.update(registrationLinks)
		.set({ revokedAt: new Date() })
		.where(and(eq(registrationLinks.branchId, branchId), isNull(registrationLinks.revokedAt)));
}

export async function findByToken(token: string) {
	const [row] = await db
		.select({ linkId: registrationLinks.id, branchId: branches.id, branchName: branches.name })
		.from(registrationLinks)
		.innerJoin(branches, eq(branches.id, registrationLinks.branchId))
		.where(
			and(
				eq(registrationLinks.token, token),
				isNull(registrationLinks.revokedAt),
				isNull(branches.deletedAt)
			)
		);
	return row ?? null;
}
