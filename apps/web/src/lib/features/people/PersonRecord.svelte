<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ApiError } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { getPerson, type PersonDetail } from '$lib/features/people/person-detail';
	import BlockError from '../../components/BlockError.svelte';
	import TextLink from '../../components/TextLink.svelte';

	let {
		id,
		children,
		loading
	}: { id: string; children: Snippet<[PersonDetail]>; loading: Snippet } = $props();
	let request = $derived(getPerson(id));
</script>

{#await request}
	{@render loading()}
{:then person}
	{@render children(person)}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<BlockError text={m.person_not_found()} />
	{:else}
		<BlockError text={m.load_person_error()} onretry={() => (request = getPerson(id))} />
	{/if}
	<TextLink href="/people">{m.back_to_people()}</TextLink>
{/await}
