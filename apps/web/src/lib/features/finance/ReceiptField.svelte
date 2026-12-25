<script lang="ts">
	import { onDestroy } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { fitJpeg, maxPhotoSize, pickPhoto } from '$lib/components/photo';
	import { Button } from '$lib/components/ui/button';
	import type { Entry } from './finance';

	let {
		entry,
		photo = $bindable(),
		disabled,
		readOnly
	}: {
		entry?: Entry;
		/** A new photo, null to remove the saved one, or undefined to leave it as it is. */
		photo?: Blob | null;
		disabled: boolean;
		readOnly: boolean;
	} = $props();
	let error = $state('');
	let reading = $state(false);
	let preview = $state('');
	const savedUrl = $derived(
		photo === undefined && entry?.receiptId
			? `/api/finance-entries/${entry.id}/receipt?v=${entry.receiptId}&size=`
			: ''
	);

	function show(next: Blob | null) {
		URL.revokeObjectURL(preview);
		preview = next ? URL.createObjectURL(next) : '';
		photo = next ?? (entry?.receiptId ? null : undefined);
	}
	onDestroy(() => URL.revokeObjectURL(preview));

	async function read(file: File) {
		error = '';
		if (file.size > maxPhotoSize) {
			error = m.photo_too_large();
			return;
		}
		reading = true;
		try {
			show(await fitJpeg(file, 1600));
		} catch {
			error = m.photo_decode_error();
		} finally {
			reading = false;
		}
	}
</script>

{#if !readOnly || savedUrl}
	<div class="grid justify-items-start gap-2" role="group" aria-label={m.finance_receipt()}>
		<p class="font-medium">{m.finance_receipt()}</p>
		{#if savedUrl}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- An API file, not an app page. -->
			<a href={savedUrl + 'full'} target="_blank" rel="noopener"
				><img
					src={savedUrl + 'thumb'}
					alt={m.finance_receipt_open()}
					class="border-border max-h-48 rounded-md border"
				/></a
			>
		{:else if preview}
			<img src={preview} alt="" class="border-border max-h-48 rounded-md border" />
		{/if}
		{#if error}<p role="alert" class="text-negative">{error}</p>{/if}
		{#if !readOnly}
			<div class="flex flex-wrap gap-2">
				<Button
					variant="secondary"
					{disabled}
					loading={reading}
					onclick={() => pickPhoto((file) => void read(file))}>{m.photo_choose()}</Button
				>
				{#if savedUrl || preview}<Button variant="tertiary" {disabled} onclick={() => show(null)}
						>{m.finance_receipt_remove()}</Button
					>{/if}
			</div>
		{/if}
	</div>
{/if}
