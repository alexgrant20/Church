<script lang="ts">
	import { api, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import type { Branch } from '../branches/branch';
	import { branchDate } from '../schedule/schedule';
	import { loadAnnouncements, type Announcement } from './announcements';
	import AnnouncementRow from './AnnouncementRow.svelte';
	import AnnouncementForm from './AnnouncementForm.svelte';

	let { branch }: { branch: Branch } = $props();
	const today = $derived(branchDate(new Date(), branch.timezone));
	let selected = $state<Announcement | null>(null);
	let open = $state(false),
		removing = $state(false),
		revision = $state(0);

	function edit(item: Announcement | null) {
		selected = item;
		open = true;
	}
	function saved() {
		open = false;
		revision++;
	}
	async function remove() {
		if (!selected) return;
		await call(api.announcements({ id: selected.id }).delete());
		toast.success(m.announcement_removed());
		saved();
	}
</script>

<div class="grid gap-4">
	<div><Button onclick={() => edit(null)}>{m.announcement_new()}</Button></div>
	<section class="border-border rounded-lg border px-3" aria-label={m.bulletin_announcements()}>
		<InfiniteList
			load={(cursor) => loadAnnouncements(branch.id, cursor)}
			key={(item) => item.id}
			resetKey={revision}
			errorText={m.announcements_load_error()}
		>
			{#snippet row(item)}<AnnouncementRow {item} {today} onclick={() => edit(item)} />{/snippet}
			{#snippet empty()}<EmptyState text={m.no_announcements()} />{/snippet}
		</InfiniteList>
	</section>
</div>

<StaffSheet bind:open title={selected?.title ?? m.announcement_new()}>
	{#if open}<AnnouncementForm
			item={selected}
			branchId={branch.id}
			{today}
			{saved}
			remove={selected ? () => (removing = true) : undefined}
		/>{/if}
</StaffSheet>
<ConfirmAction
	bind:open={removing}
	title={m.announcement_remove_title({ name: selected?.title ?? '' })}
	label={m.announcement_remove()}
	run={remove}
/>
