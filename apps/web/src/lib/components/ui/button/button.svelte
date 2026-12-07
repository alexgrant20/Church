<script lang="ts" module>
	import { cn } from '$lib/utils/utils.js';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger-outline';
	export type ButtonSize = 'default' | 'icon';
	export type ButtonProps = HTMLButtonAttributes & {
		variant?: ButtonVariant;
		size?: ButtonSize;
		loading?: boolean;
		ref?: HTMLButtonElement | null;
	};

	export function buttonVariants({
		variant = 'primary',
		size = 'default'
	}: Pick<ButtonProps, 'variant' | 'size'>) {
		return cn('ui-button', `ui-${variant}`, size === 'icon' && 'ui-icon-button');
	}
</script>

<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	let {
		variant,
		size,
		loading = false,
		type = 'button',
		ref = $bindable(null),
		disabled,
		class: className,
		children,
		...props
	}: ButtonProps = $props();
</script>

<button
	bind:this={ref}
	{type}
	disabled={disabled || loading}
	aria-busy={loading || undefined}
	class={cn(buttonVariants({ variant, size }), className)}
	{...props}
>
	<span class:opacity-0={loading} class="inline-flex min-w-0 items-center justify-center gap-1.5"
		>{@render children?.()}</span
	>
	{#if loading}<Ellipsis class="absolute size-4" aria-hidden="true" />{/if}
</button>
