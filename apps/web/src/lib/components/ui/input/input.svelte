<script lang="ts">
	import { cn } from '$lib/utils/utils.js';
	import type { HTMLInputAttributes } from 'svelte/elements';

	type InputProps = Omit<HTMLInputAttributes, 'type'> & {
		type?: 'text' | 'email' | 'tel' | 'url' | 'search' | 'password' | 'time' | 'datetime-local';
		ref?: HTMLInputElement | null;
	};

	let {
		ref = $bindable(null),
		value = $bindable(''),
		class: className,
		type = 'text',
		...props
	}: InputProps = $props();
</script>

<input bind:this={ref} bind:value {type} class={cn('ui-control w-full', className)} {...props} />
