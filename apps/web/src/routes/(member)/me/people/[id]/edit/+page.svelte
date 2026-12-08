<script lang="ts">
	import type { PageProps } from './$types';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import MemberPersonForm from '$lib/features/member/MemberPersonForm.svelte';
	import { getMyPerson } from '$lib/features/member/member';
	import { m } from '$lib/paraglide/messages.js';

	let { params }: PageProps = $props();
	let request = $derived(getMyPerson(params.id));
	const reload = () => (request = getMyPerson(params.id));
</script>

<TextLink href={'/me/people/' + params.id} class="mb-3 inline-block">{m.cancel()}</TextLink>
{#await request}
	<div role="status" aria-label={m.loading()}><Skeleton class="h-8 w-2/3" /></div>
{:then person}
	<PageTitle title={person.fullName} />
	{#if person.canEdit}
		{#key person.updatedAt}<MemberPersonForm {person} onreload={reload} />{/key}
	{:else}
		<BlockError text={m.error_forbidden()} />
	{/if}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<BlockError text={m.person_not_found()} />
	{:else}
		<BlockError text={m.load_person_error()} onretry={reload} />
	{/if}
{/await}
