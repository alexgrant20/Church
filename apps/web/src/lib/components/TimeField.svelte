<script lang="ts">
	import { TimeField } from 'bits-ui';
	import { parseTime } from '@internationalized/date';
	import { fieldError } from '$lib/utils/field-error';
	import { dateLocale, segmentText } from '$lib/utils/locale';

	const id = $props.id();
	let {
		value = $bindable(''),
		label,
		error
	}: {
		/** Hours and minutes, such as 09:30. */
		value?: string;
		label: string;
		error?: string;
	} = $props();
	const time = $derived(value ? parseTime(value) : undefined);
</script>

<div class="grid gap-1.5">
	<TimeField.Root
		locale={dateLocale()}
		hourCycle={24}
		value={time}
		errorMessageId={error ? id : undefined}
		onValueChange={(next) => (value = next?.toString().slice(0, 5) ?? '')}
	>
		<TimeField.Label class="font-medium">{label}</TimeField.Label>
		<TimeField.Input>
			{#snippet child({ props, segments })}
				<div
					{...props}
					class="ui-control flex items-center tabular-nums"
					aria-invalid={error ? true : undefined}
					{...error ? { 'aria-describedby': id } : {}}
				>
					{#each segments as segment, position (position)}
						<TimeField.Segment
							part={segment.part}
							class="data-placeholder:text-muted rounded-sm px-0.5"
							>{segmentText(segment.part, segment.value)}</TimeField.Segment
						>
					{/each}
				</div>
			{/snippet}
		</TimeField.Input>
	</TimeField.Root>
	{#if error}<small {id} class="text-negative">{fieldError(error)}</small>{/if}
</div>
