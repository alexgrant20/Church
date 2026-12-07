<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ApiError } from '$lib/api';
	import { m } from '$lib/paraglide/messages.js';
	import { getPerson, type PersonDetail } from '$lib/person-detail';
	import BlockError from './BlockError.svelte';
	import TextLink from './TextLink.svelte';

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
	<BlockError
		text={error instanceof ApiError && error.status === 404
			? m.person_not_found()
			: m.load_person_error()}
		onretry={() => (request = getPerson(id))}
	/>
	<TextLink href="/people">{m.back_to_people()}</TextLink>
{/await}
