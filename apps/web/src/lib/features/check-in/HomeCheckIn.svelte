<script lang="ts">
	import type { BulletinHome, MemberServiceCheckIn } from '@grii/shared';
	import { onMount } from 'svelte';
	import { api, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceDay, serviceHours } from '$lib/components/service-format';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { m } from '$lib/paraglide/messages.js';
	import FamilyCheckIn from './FamilyCheckIn.svelte';
	import PreCheckIn from './PreCheckIn.svelte';

	let { nextService }: { nextService: BulletinHome['nextService'] } = $props();
	let card = $state<MemberServiceCheckIn | null>(null);
	let loading = $state(true);
	let failed = $state(false);
	let pending: Promise<void> | null = null;
	let sequence = 0;
	function refresh(afterWrite = false) {
		if (pending && !afterWrite) return pending;
		const started = ++sequence;
		pending = call(api.me['check-in'].get())
			.then(
				(value) => {
					if (started !== sequence) return;
					// Without a service the API answers with an empty body, which arrives as ''.
					card = value || null;
					failed = false;
				},
				() => {
					if (started === sequence) failed = true;
				}
			)
			.finally(() => {
				if (started !== sequence) return;
				loading = false;
				pending = null;
			});
		return pending;
	}
	onMount(() => {
		refresh();
		const visible = () => {
			if (document.visibilityState === 'visible') refresh();
		};
		const timer = window.setInterval(visible, 60_000);
		document.addEventListener('visibilitychange', visible);
		return () => {
			sequence++;
			window.clearInterval(timer);
			document.removeEventListener('visibilitychange', visible);
		};
	});
</script>

{#if card && (card.open || card.preCheckIn.on) && (card.service.id !== nextService?.id || card.service.startsAt !== nextService?.startsAt)}
	<article class="border-border bg-surface grid min-w-0 gap-2 rounded-xl border p-4 wrap-anywhere">
		<h3 class="font-semibold">{card.service.name}</h3>
		<p class="text-muted tabular-nums">
			<small
				>{m.service_date_time({
					date: serviceDay(card.service.startsAt, card.service.timezone),
					time: serviceHours(card.service.startsAt, card.service.endsAt, card.service.timezone)
				})}</small
			>
		</p>
	</article>
{:else if nextService}
	<ServiceCard service={nextService} timeZone={nextService.timezone} density="member" />
{:else if !loading}
	<EmptyState text={m.no_services_this_week()} />
{/if}
<TextLink href="/check-in" class="inline-flex min-h-12 items-center"
	>{m.at_another_church()}</TextLink
>
{#if loading}
	<Skeleton class="h-12 w-full" />
{:else if failed}
	<BlockError text={m.check_in_load_error()} onretry={() => refresh()} />
{/if}
{#if card?.open}
	{#key card.service.id}
		<FamilyCheckIn {card} method="home" onDone={() => refresh(true)} />
	{/key}
{/if}
{#if card?.preCheckIn.on}
	{#key card.service.id}<PreCheckIn
			{card}
			timeZone={card.service.timezone}
			ondone={() => refresh(true)}
		/>{/key}
{/if}
