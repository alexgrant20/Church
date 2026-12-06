<script lang="ts">
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: AlertDialogPrimitive.TriggerProps = $props();
</script>

<AlertDialogPrimitive.Trigger
	bind:ref
	data-slot="alert-dialog-trigger"
	class={['ui-button ui-secondary', className]}
	{...restProps}
/>
