<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import type { HTMLInputAttributes } from 'svelte/elements';
	let {
		label,
		checked = $bindable(false),
		class: className,
		...props
	}: Omit<HTMLInputAttributes, 'type' | 'value'> & { label: string } = $props();
</script>

<label class={['flex min-h-8 items-center gap-2 wrap-anywhere', className]}>
	<span class="relative grid size-4 shrink-0 place-items-center">
		<input
			type="checkbox"
			bind:checked
			class="peer border-control checked:border-text size-4 appearance-none rounded-sm border bg-transparent"
			{...props}
		/>
		<Check
			aria-hidden="true"
			class="pointer-events-none invisible absolute size-3 peer-checked:visible"
		/>
	</span>
	{label}
</label>
