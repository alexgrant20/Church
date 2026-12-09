<script lang="ts">
	import { onDestroy } from 'svelte';
	import { api, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import Avatar from '$lib/components/Avatar.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import PhotoCropper from '$lib/components/PhotoCropper.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import type { PersonDetail } from './person-detail';

	let { person, editable }: { person: PersonDetail; editable: boolean } = $props();
	let preview = $state<string | null | undefined>(undefined);
	const src = $derived(preview === undefined ? person.photoUrl : preview);
	let open = $state(false),
		removing = $state(false);
	let active = true;

	function setPreview(next: string | null) {
		if (preview) URL.revokeObjectURL(preview);
		preview = next;
	}
	onDestroy(() => {
		active = false;
		if (preview) URL.revokeObjectURL(preview);
	});

	async function save(blob: Blob) {
		await call(
			api
				.people({ id: person.id })
				.photo.put({ photo: new File([blob], 'photo.jpg', { type: 'image/jpeg' }) })
		);
		if (active) setPreview(URL.createObjectURL(blob));
		open = false;
		toast.success(m.photo_saved());
	}

	async function remove() {
		await call(api.people({ id: person.id }).photo.delete());
		setPreview(null);
		toast.success(m.photo_removed());
	}
</script>

<div class="grid justify-items-start gap-2">
	<Avatar name={person.fullName} {src} size={96} />
	{#if editable}
		<div class="flex flex-wrap gap-2">
			<Button variant="secondary" onclick={() => (open = true)}>{m.change_photo()}</Button>
			{#if src}<Button variant="tertiary" onclick={() => (removing = true)}
					>{m.remove_photo()}</Button
				>{/if}
		</div>
	{/if}
</div>

{#if editable}
	<StaffSheet bind:open title={m.change_photo()}>
		{#if open}<PhotoCropper onDone={save} />{/if}
	</StaffSheet>
	<ConfirmAction
		bind:open={removing}
		title={m.remove_photo_title({ name: person.fullName })}
		label={m.remove_photo()}
		run={remove}
	/>
{/if}
