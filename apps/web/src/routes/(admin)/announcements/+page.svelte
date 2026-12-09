<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import AnnouncementList from '$lib/features/announcements/AnnouncementList.svelte';
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';
</script>

<svelte:head><title>{m.bulletin_announcements()}</title></svelte:head>

<BranchWorkspace title={m.bulletin_announcements()}>
	{#snippet children(branch)}<AnnouncementList {branch} />{/snippet}
</BranchWorkspace>
