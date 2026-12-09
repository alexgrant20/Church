<script lang="ts">
	import { onDestroy } from 'svelte';
	import { removePersonPhoto, uploadPersonPhoto } from '$lib/api/person-photo';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import PhotoCropper from '$lib/components/PhotoCropper.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Sheet from '$lib/components/ui/sheet';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';

	let {
		person,
		src,
		profile = false,
		onChange
	}: {
		person: { id: string; fullName: string };
		src: string | null;
		profile?: boolean;
		onChange: (id: string, photo: Blob | null) => void;
	} = $props();
	let open = $state(false);
	let removing = $state(false);
	let saving = $state(false);
	let active = true;
	onDestroy(() => {
		active = false;
	});

	async function save(blob: Blob) {
		saving = true;
		try {
			await uploadPersonPhoto(person.id, blob);
			if (!active) return;
			onChange(person.id, blob);
			open = false;
			toast.success(profile ? m.your_photo_updated() : m.photo_saved());
		} finally {
			saving = false;
		}
	}

	async function remove() {
		await removePersonPhoto(person.id);
		if (!active) return;
		onChange(person.id, null);
		toast.success(m.photo_removed());
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				disabled={saving}
				variant={profile ? 'primary' : 'secondary'}
				class={profile ? 'min-h-14 w-full' : ''}>{m.change_photo()}</Button
			>
		{/snippet}
	</Sheet.Trigger>
	<Sheet.Content
		class="density-member"
		aria-describedby={undefined}
		showCloseButton={!saving}
		escapeKeydownBehavior={saving ? 'ignore' : 'close'}
		interactOutsideBehavior={saving ? 'ignore' : 'close'}
	>
		<Sheet.Title class="pr-12 text-xl font-semibold">{m.change_photo()}</Sheet.Title>
		{#if open}
			<PhotoCropper onDone={save} uploadError={m.member_photo_upload_error()} />
			{#if src}
				<Button
					variant="danger-outline"
					disabled={saving}
					onclick={() => {
						open = false;
						removing = true;
					}}>{m.remove_photo()}</Button
				>
			{/if}
		{/if}
	</Sheet.Content>
</Sheet.Root>

<ConfirmAction
	bind:open={removing}
	title={m.remove_photo_title({ name: person.fullName })}
	label={m.remove_photo()}
	run={remove}
	density="member"
/>
