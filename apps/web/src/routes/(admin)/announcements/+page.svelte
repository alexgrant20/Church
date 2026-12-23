<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from '$lib/components/ui/button';
	import AnnouncementList from '$lib/features/announcements/AnnouncementList.svelte';
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';

	let open = $state(false);
</script>

<svelte:head><title>{m.bulletin_announcements()}</title></svelte:head>

<BranchWorkspace title={m.bulletin_announcements()}>
	{#snippet primary()}<Button onclick={() => (open = true)}>{m.announcement_new()}</Button
		>{/snippet}
	{#snippet children(branch)}<AnnouncementList {branch} bind:open />{/snippet}
</BranchWorkspace>
