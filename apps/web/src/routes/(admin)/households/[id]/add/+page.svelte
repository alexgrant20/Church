<script lang="ts">
	import { personParams } from '@grii/shared';
	import { page } from '$app/state';
	import HouseholdForm from '$lib/features/people/HouseholdForm.svelte';

	const origin = $derived(personParams.safeParse({ id: page.url.searchParams.get('from') }).data);
</script>

{#key page.params.id}
	<HouseholdForm householdId={page.params.id} from={origin?.id} />
{/key}
