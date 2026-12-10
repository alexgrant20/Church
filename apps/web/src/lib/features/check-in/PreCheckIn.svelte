<script lang="ts">
	import { preCheckInInput, type MemberServiceCheckIn } from '@grii/shared';
	import { untrack } from 'svelte';
	import { api, call } from '$lib/api/api';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import { serviceClock, serviceDay } from '$lib/components/service-format';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';

	let {
		card,
		timeZone,
		ondone
	}: { card: MemberServiceCheckIn; timeZone: string; ondone: () => void } = $props();
	let changes = $state<Record<string, boolean>>({});
	let busy = $state(false);
	let failed = $state(false);
	const picks = $derived(
		card.household
			.filter(({ personId }) => changes[personId] ?? card.preCheckIn.picked.includes(personId))
			.map(({ personId }) => personId)
	);
	async function save() {
		if (!card.preCheckIn.open || busy) return;
		busy = true;
		failed = false;
		try {
			await call(
				api
					.services({ id: card.service.id })
					['pre-check-in'].put(preCheckInInput.parse({ personIds: picks }))
			);
			toast.success(m.pre_check_in_saved());
			ondone();
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
	$effect(() => {
		const saved = card.preCheckIn.picked;
		changes = Object.fromEntries(
			Object.entries(untrack(() => changes)).filter(
				([id, checked]) => saved.includes(id) !== checked
			)
		);
	});
</script>

<section aria-label={m.who_is_coming()} class="border-border grid gap-2 rounded-xl border p-4">
	<h3 class="font-semibold">{m.who_is_coming()}</h3>
	{#if card.preCheckIn.open && card.preCheckIn.closesAt}
		<p class="text-muted">
			{m.pre_check_in_closes({
				date: serviceDay(card.preCheckIn.closesAt, timeZone),
				time: serviceClock(card.preCheckIn.closesAt, timeZone)
			})}
		</p>
	{:else}<p class="text-muted">{m.pre_check_in_closed()}</p>{/if}
	<ul class="divide-rule divide-y">
		{#each card.household as person (person.personId)}
			<li>
				{#if card.preCheckIn.open}
					<Checkbox
						label={person.fullName}
						class="min-h-12 py-2"
						disabled={busy}
						bind:checked={
							() => picks.includes(person.personId),
							(checked) => (changes = { ...changes, [person.personId]: checked })
						}
					/>
				{:else}<div
						class="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2 wrap-anywhere"
					>
						<span>{person.fullName}</span><small class="text-muted"
							>{card.preCheckIn.picked.includes(person.personId)
								? m.pre_check_in_coming()
								: m.pre_check_in_no_response()}</small
						>
					</div>{/if}
			</li>
		{/each}
	</ul>
	{#if failed}<p role="alert" class="text-negative">{m.check_in_save_error()}</p>{/if}
	{#if card.preCheckIn.open}<Button variant="secondary" class="w-full" loading={busy} onclick={save}
			>{m.save()}</Button
		>{/if}
</section>
