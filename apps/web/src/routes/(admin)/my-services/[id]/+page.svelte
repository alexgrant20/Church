<script lang="ts">
	import { ApiError } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import SermonForm from '$lib/features/schedule/SermonForm.svelte';
	import { getSermon } from '$lib/features/schedule/sermons';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	let revision = $state(0);
	const loading = $derived.by(() => {
		void revision;
		return getSermon(params.id);
	});
</script>

<svelte:head><title>{m.sermon_editor()}</title></svelte:head>

<div class="grid gap-5">
	{#await loading}
		<PageTitle title={m.sermon_editor()} />
		<SkeletonRows rows={4} columns={['minmax(0, 1fr)']} />
	{:then service}
		<PageTitle
			title={m.sermon_editor()}
			subtitle={m.sermon_service_context({
				branch: service.branchName,
				date: serviceDay(service.startsAt, service.branchTimezone, true)
			})}
		/>
		<TextLink href={'/services/' + service.id + '/attendance'}>{m.attendance()}</TextLink>
		{#key service.id}<SermonForm {service} />{/key}
	{:catch error}
		<PageTitle title={m.sermon_editor()} />
		{#if error instanceof ApiError && error.status === 404}
			<BlockError text={m.page_not_found_message()} />
		{:else}
			<BlockError text={m.sermon_load_error()} onretry={() => revision++} />
		{/if}
	{/await}
</div>
