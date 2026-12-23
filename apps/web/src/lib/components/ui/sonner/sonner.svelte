<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { Toaster as Sonner } from 'svelte-sonner';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import X from '@lucide/svelte/icons/x';
	import { m } from '$lib/paraglide/messages.js';
	import { theme } from '$lib/utils/theme.svelte';

	const phone = new MediaQuery('(max-width: 640px)');
</script>

<Sonner
	theme={theme.current}
	class="grii-toaster"
	style="--normal-bg:var(--surface); --normal-text:var(--text); --normal-border:var(--control); --normal-bg-hover:var(--raised); --normal-border-hover:var(--muted); --border-radius:0.625rem;"
	position={phone.current ? 'bottom-center' : 'bottom-right'}
	mobileOffset={{ bottom: '5.5rem' }}
	closeButton
	containerAriaLabel={m.notifications()}
	closeButtonAriaLabel={m.dismiss_notification()}
>
	{#snippet successIcon()}<CircleCheck class="text-muted size-4" aria-hidden="true" />{/snippet}
	{#snippet errorIcon()}<CircleAlert class="text-muted size-4" aria-hidden="true" />{/snippet}
	{#snippet closeIcon()}<X class="text-muted size-4" aria-hidden="true" />{/snippet}
</Sonner>
