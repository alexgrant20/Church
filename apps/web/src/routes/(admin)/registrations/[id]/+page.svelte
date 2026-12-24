<script lang="ts">
	import type { PageProps } from './$types';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import DecisionBar from '$lib/features/registrations/DecisionBar.svelte';
	import { pending } from '$lib/features/registrations/pending.svelte';
	import PersonCard from '$lib/features/registrations/PersonCard.svelte';
	import { getRegistration } from '$lib/features/registrations/registrations';
	import { m } from '$lib/paraglide/messages.js';

	let { params }: PageProps = $props();
	let request = $derived(getRegistration(params.id));
	const reload = () => (request = getRegistration(params.id));

	// Someone else may have decided it already, which also lowers the number in the menu.
	function changed() {
		void pending.refresh();
		reload();
	}
</script>

<TextLink href="/registrations" class="mb-3 inline-block">{m.back_to_registrations()}</TextLink>
{#await request}
	<div role="status" aria-label={m.loading()} class="grid gap-4">
		<Skeleton class="h-8 w-2/5" />
		{#each { length: 2 }, i (i)}
			<div class="border-border grid gap-2 rounded-xl border p-4">
				<Skeleton class="h-6 w-1/3" /><Skeleton class="h-4 w-3/5" /><Skeleton class="h-4 w-1/2" />
			</div>
		{/each}
	</div>
{:then registration}
	{@const name =
		registration.people.find((p) => p.submitted.isRegistrant)?.submitted.fullName ?? m.new_person()}
	<PageTitle title={name} subtitle={m.contact_email() + ': ' + registration.contactEmail} />
	<h2 class="sr-only">{m.registration_people()}</h2>
	<div class="mt-4 grid gap-4">
		{#each registration.people as person, i (i)}
			<PersonCard {person} />
		{/each}
	</div>
	{#if registration.status === 'pending'}
		<DecisionBar {registration} {name} onchanged={changed} />
	{:else}
		<div class="mt-4"><StatusPill tone="neutral" label={m.already_decided()} /></div>
	{/if}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<BlockError text={m.registration_not_found()} />
	{:else}
		<BlockError text={m.load_registration_error()} onretry={reload} />
	{/if}
{/await}
