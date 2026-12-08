<script lang="ts">
	import { maskIdentity } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import { personValue } from '$lib/utils/format';
	import { Button } from '../../components/ui/button';
	import type { RegisterBlock } from './register-draft';

	let {
		blocks,
		busy,
		message,
		onedit,
		onsend
	}: {
		blocks: RegisterBlock[];
		busy: boolean;
		message: string;
		onedit: () => void;
		onsend: () => void;
	} = $props();
</script>

<ul class="mt-6 grid list-none gap-3 p-0">
	{#each blocks as { key, value } (key)}
		<li class="border-border grid gap-1 rounded-xl border p-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<strong class="min-w-0 wrap-anywhere">{value.fullName}</strong>
				<Button variant="tertiary" onclick={onedit}>{m.edit()}</Button>
			</div>
			<small>
				{personValue('householdRelation', value.householdRelation)} ·
				{personValue('birthDate', value.birthDate)}
			</small>
			{#if value.identityType && value.identityNumber}
				<small class="font-mono tabular-nums"
					>{maskIdentity(value.identityType, value.identityNumber)}</small
				>
			{/if}
		</li>
	{/each}
</ul>
{#if message}<p role="alert" class="text-negative mt-4">{message}</p>{/if}
<Button class="mt-6 min-h-14 w-full" loading={busy} disabled={busy} onclick={onsend}
	>{m.send_registration()}</Button
>
