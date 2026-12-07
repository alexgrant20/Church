<script lang="ts">
	import { resolve } from '$app/paths';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	let { href, children, ...props }: HTMLAnchorAttributes & { href: string } = $props();
</script>

{#if href.startsWith('/') && !href.startsWith('//')}
	<a href={resolve(...([href] as Extract<Parameters<typeof resolve>, [string]>))} {...props}
		>{@render children?.()}</a
	>
{:else}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- External URLs and fragment links do not have an app base path. -->
	<a {href} {...props}>{@render children?.()}</a>
{/if}
