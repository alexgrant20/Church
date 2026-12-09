<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { getServices } from './public-api';

	let { code }: { code: string } = $props();
	const heading = $props.id();
</script>

<section aria-labelledby={heading} class="grid min-w-0 gap-3">
	<h2 id={heading} class="font-semibold">{m.services_upcoming()}</h2>
	<InfiniteList
		load={(cursor) => getServices(code, 'upcoming', cursor)}
		resetKey={code}
		key={(service) => service.id}
		errorText={m.load_public_services_error()}
		notFoundText={m.page_not_found_message()}
	>
		{#snippet row(service)}
			<TextLink
				href={'/worship/' + service.id}
				class="hover:bg-raised rounded-xl no-underline [&>article]:bg-transparent"
			>
				<ServiceCard {service} timeZone={service.timezone} density="member" />
			</TextLink>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.no_upcoming_services()} />{/snippet}
	</InfiniteList>
</section>
