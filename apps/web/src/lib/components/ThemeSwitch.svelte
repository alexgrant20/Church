<script lang="ts">
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import { theme } from '$lib/utils/theme.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from './ui/button';
</script>

<Button
	variant="tertiary"
	size="icon"
	aria-label={m.dark()}
	aria-pressed={theme.current === 'dark'}
	onclick={theme.toggle}
>
	{#if theme.current === 'light'}<Moon aria-hidden="true" />{:else}<Sun aria-hidden="true" />{/if}
</Button>
