<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { children }: { children: Snippet } = $props();
</script>

{#if page.route.id === '/(public)/login-request' || page.route.id === '/(public)/register/[token]'}
	<MemberShell title={m.app_name()} signedIn={false}>{@render children()}</MemberShell>
{:else}
	{@render children()}
{/if}
