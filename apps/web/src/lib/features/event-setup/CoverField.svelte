<script lang="ts">
	import { call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import PhotoCropper from '$lib/components/PhotoCropper.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import { Button } from '$lib/components/ui/button';
	import { eventApi, type StaffEvent } from './setup-api';

	let { event, saved }: { event: StaffEvent; saved: () => void } = $props();
	let open = $state(false);
	let removing = $state(false);
	let stamp = $state(0);

	async function upload(blob: Blob) {
		await call(
			eventApi(event.id).cover.put({ photo: new File([blob], 'cover.jpg', { type: 'image/jpeg' }) })
		);
		stamp++;
		open = false;
		saved();
	}
	async function remove() {
		await call(eventApi(event.id).cover.delete());
		saved();
	}
</script>

<section class="border-border grid gap-2 border-t pt-4">
	<h2 class="font-semibold">{m.setup_cover()}</h2>
	{#if event.coverUrl}<img
			class="aspect-video w-full max-w-80 rounded-md object-cover"
			alt=""
			src={event.coverUrl + '&v=' + stamp}
		/>{/if}
	<div class="flex flex-wrap gap-2">
		<Button variant="secondary" onclick={() => (open = true)}>{m.setup_change_cover()}</Button>
		{#if event.coverUrl}<Button variant="tertiary" onclick={() => (removing = true)}
				>{m.setup_remove_cover()}</Button
			>{/if}
	</div>
</section>

<StaffSheet bind:open title={m.setup_change_cover()}>
	{#if open}<PhotoCropper density="staff" aspect={16 / 9} onDone={upload} />{/if}
</StaffSheet>
<ConfirmAction
	bind:open={removing}
	title={m.setup_remove_cover_title({ event: event.title })}
	label={m.setup_remove_cover()}
	run={remove}
/>
