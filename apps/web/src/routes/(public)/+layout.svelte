<script lang="ts">
	import type { Snippet } from 'svelte';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { children }: { children: Snippet } = $props();
</script>

<MemberShell title={m.app_name()} signedIn={false}>{@render children()}</MemberShell>
