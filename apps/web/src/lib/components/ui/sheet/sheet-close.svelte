<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: SheetPrimitive.CloseProps = $props();
</script>

<SheetPrimitive.Close
	bind:ref
	data-slot="sheet-close"
	class={['ui-button ui-secondary', className]}
	{...restProps}
/>
