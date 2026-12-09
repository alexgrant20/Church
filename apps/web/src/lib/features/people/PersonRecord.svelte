<script lang="ts">
	import type { Snippet } from 'svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import { session } from '$lib/api/session.svelte';
	import { ApiError } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { getPerson, type PersonDetail } from '$lib/features/people/person-detail';
	import BlockError from '../../components/BlockError.svelte';
	import TextLink from '../../components/TextLink.svelte';

	let {
		id,
		writable = false,
		children,
		loading
	}: {
		id: string;
		writable?: boolean;
		children: Snippet<[PersonDetail]>;
		loading: Snippet;
	} = $props();
	let request = $derived(getPerson(id));
</script>

{#await request}
	{@render loading()}
{:then person}
	{#if writable && !canManageBranch(session.actor?.roles ?? [], person.homeBranchId)}
		<BlockError text={m.person_not_found()} />
		<TextLink href="/people">{m.back_to_people()}</TextLink>
	{:else}
		{@render children(person)}
	{/if}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<BlockError text={m.person_not_found()} />
	{:else}
		<BlockError text={m.load_person_error()} onretry={() => (request = getPerson(id))} />
	{/if}
	<TextLink href="/people">{m.back_to_people()}</TextLink>
{/await}
