<script lang="ts">
	import { RadioGroup as RadioGroupPrimitive } from 'bits-ui';
	import { cn, type WithoutChildrenOrChild } from '$lib/utils/utils.js';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithoutChildrenOrChild<RadioGroupPrimitive.ItemProps> = $props();
</script>

<RadioGroupPrimitive.Item
	bind:ref
	data-slot="radio-group-item"
	class={cn('ui-radio', className)}
	{...restProps}
>
	{#snippet children({ checked })}
		{#if checked}<span class="bg-text size-2 rounded-full"></span>{/if}
	{/snippet}
</RadioGroupPrimitive.Item>
