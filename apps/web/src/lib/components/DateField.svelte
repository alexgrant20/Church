<script lang="ts">
	import { DateField } from 'bits-ui';
	import { parseDate } from '@internationalized/date';
	import { fieldError } from '$lib/utils/field-error';
	import { dateLocale } from '$lib/utils/locale';
	import { m } from '$lib/paraglide/messages.js';

	const id = $props.id();
	let {
		value = $bindable(''),
		label,
		error,
		max,
		disabled = false,
		class: className
	}: {
		value?: string;
		label: string;
		error?: string;
		max?: string;
		disabled?: boolean;
		class?: string;
	} = $props();
	const date = $derived(value ? parseDate(value) : undefined);
	const limit = $derived(max ? parseDate(max) : undefined);
	const message = $derived(
		error
			? fieldError(error)
			: date && limit && date.compare(limit) > 0
				? m.date_limit({
						max: limit.toDate('UTC').toLocaleDateString(dateLocale(), { timeZone: 'UTC' })
					})
				: ''
	);
</script>

<div class="grid gap-1.5">
	<DateField.Root
		locale={dateLocale()}
		{disabled}
		value={date}
		maxValue={limit}
		errorMessageId={message ? id : undefined}
		onValueChange={(next) => (value = next?.toString() ?? '')}
	>
		<DateField.Label class="font-medium">{label}</DateField.Label>
		<DateField.Input>
			{#snippet child({ props, segments })}
				<div
					{...props}
					class={['ui-control flex items-center tabular-nums', className]}
					aria-invalid={message ? true : undefined}
					{...message ? { 'aria-describedby': id } : {}}
				>
					{#each segments as segment, position (position)}
						<DateField.Segment
							part={segment.part}
							class="data-placeholder:text-muted rounded-sm px-0.5"
							>{segment.value}</DateField.Segment
						>
					{/each}
				</div>
			{/snippet}
		</DateField.Input>
	</DateField.Root>
	{#if message}<small {id} class="text-negative">{message}</small>{/if}
</div>
