import { inTransaction, type Tx } from '../../db/client';
import { NotFoundError, ValidationError } from '../../errors';
import { diffChanges } from '../audit/diff';
import { auditEntry, lockOpenEntry, readableEntry } from '../finance/entry-service';
import type { Actor } from '../scope/actor';
import { maxPhotoBytes, processReceipt } from './process';
import { findLiveAttachment, insertImageAttachment, removeLiveAttachment } from './repository';
import { storedPhoto, type PhotoSize } from './service';
import { removePhotoFiles, writePhotoFiles } from './store';

export async function setReceipt(actor: Actor, entryId: string, file: File) {
	// Checked before the photo is processed, so nobody without access costs the server that work.
	const { kind } = await readableEntry(actor, entryId);
	if (kind !== 'expense') throw new ValidationError({ photo: 'error_invalid' });
	if (file.size > maxPhotoBytes) throw new ValidationError({ photo: 'error_photo_too_large' });
	const { full, thumb, width, height } = await processReceipt(
		new Uint8Array(await file.arrayBuffer())
	);
	const keys = await writePhotoFiles(full, thumb);
	try {
		return await inTransaction((tx) =>
			changeReceipt(tx, actor, entryId, () =>
				insertImageAttachment(tx, {
					...keys,
					ownerType: 'finance_receipt',
					ownerId: entryId,
					uploadedByPersonId: actor.personId,
					bytes: full.byteLength,
					width,
					height
				})
			)
		);
	} catch (error) {
		await removePhotoFiles(keys.fileKey, keys.thumbKey);
		throw error;
	}
}

export function deleteReceipt(actor: Actor, entryId: string) {
	return inTransaction((tx) => changeReceipt(tx, actor, entryId));
}

async function changeReceipt(
	tx: Tx,
	actor: Actor,
	entryId: string,
	add?: () => Promise<{ id: string }>
) {
	const { entry } = await lockOpenEntry(tx, actor, entryId);
	const before = await removeLiveAttachment(tx, 'finance_receipt', entryId);
	const after = await add?.();
	const receiptId = after?.id ?? null;
	if (before || after)
		await auditEntry(
			tx,
			actor,
			entry,
			'updated',
			diffChanges({ receipt: before?.id ?? null }, { receipt: receiptId })
		);
	return { receiptId };
}

export async function getReceipt(actor: Actor, entryId: string, size: PhotoSize) {
	await readableEntry(actor, entryId);
	const receipt = await findLiveAttachment('finance_receipt', entryId);
	if (!receipt) throw new NotFoundError();
	return storedPhoto(receipt, size);
}
