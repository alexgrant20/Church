<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: SheetPrimitive.TriggerProps = $props();
</script>

<SheetPrimitive.Trigger
	bind:ref
	data-slot="sheet-trigger"
	class={['ui-button ui-secondary', className]}
	{...restProps}
/>
