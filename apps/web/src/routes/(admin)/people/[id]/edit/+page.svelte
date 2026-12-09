<script lang="ts">
	import type { PageProps } from './$types';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import PersonEditForm from '$lib/features/people/PersonEditForm.svelte';
	import PersonRecord from '$lib/features/people/PersonRecord.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { m } from '$lib/paraglide/messages.js';

	let { params }: PageProps = $props();
</script>

<svelte:head><title>{m.edit_person()}</title></svelte:head>
<PageTitle title={m.edit_person()} />
<PersonRecord id={params.id} writable>
	{#snippet loading()}
		<div
			role="status"
			aria-label={m.loading()}
			class="mt-6 grid max-w-3xl gap-x-6 gap-y-4 sm:grid-cols-2"
		>
			{#each Array(9).keys() as index (index)}
				<div class="grid gap-1.5">
					<Skeleton class="h-5 w-20" /><Skeleton class="h-10 w-full" />
				</div>
			{/each}
		</div>
	{/snippet}
	{#snippet children(person)}
		{#key person.id}<PersonEditForm {person} />{/key}
	{/snippet}
</PersonRecord>
