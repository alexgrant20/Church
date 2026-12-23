<script lang="ts">
	import { ApiError } from '$lib/api/api';
	import type { Me } from '$lib/api/session.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import MarkdownView from '$lib/components/MarkdownView.svelte';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import PrintHeader from '$lib/components/PrintHeader.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { serviceDay, serviceHours, serviceLanguage } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import PageActions from './PageActions.svelte';
	import { getService } from './public-api';

	let { actor, id }: { actor: Me | null; id: string } = $props();
	let retry = $state(0);
	const request = $derived.by(() => {
		void retry;
		return getService(id);
	});
</script>

<svelte:head><title>{m.sermon_summary()}</title></svelte:head>

{#await request}
	<MemberShell title={m.app_name()} signedIn={!!actor} pathname="/worship">
		<h1 class="text-2xl font-semibold">{m.sermon_summary()}</h1>
		<SkeletonRows rows={4} columns={['minmax(0, 1fr)']} />
	</MemberShell>
{:then service}
	{@const title = service.sermonTitle ?? service.name}
	{@const date = serviceDay(service.startsAt, service.timezone, true)}
	{@const time = serviceHours(service.startsAt, service.endsAt, service.timezone)}
	{@const language = serviceLanguage(service.language)}
	{@const dateTime = m.service_date_time({ date, time })}
	<MemberShell title={service.hostBranchName} signedIn={!!actor} pathname="/worship">
		<PrintHeader branchName={service.hostBranchName} subtitle={date} />
		<header class="mb-5 grid gap-3">
			<h1 class="text-2xl font-semibold">{title}</h1>
			{#if service.biblePassage}<p class="text-muted">{service.biblePassage}</p>{/if}
			{#if service.speaker}
				<div class="flex flex-wrap items-center gap-3">
					<div data-no-print>
						<Avatar name={service.speaker.name} src={service.speaker.photoUrl} size={48} />
					</div>
					<div class="min-w-0">
						<p class="font-medium">{service.speaker.name}</p>
						{#if service.speaker.visiting}<small class="text-muted block"
								>{m.visiting_speaker()}</small
							>{/if}
						<small class="text-muted tabular-nums">{dateTime}</small>
					</div>
				</div>
			{:else}
				<p class="text-muted tabular-nums"><small>{dateTime}</small></p>
			{/if}
			<div data-no-print class="text-muted">
				{#if service.sermonTitle && service.sermonTitle !== service.name}<small class="block"
						>{service.name}</small
					>{/if}
				<small
					>{service.location
						? m.service_place_language({ place: service.location, language })
						: language}</small
				>
			</div>
			<PageActions {title} />
		</header>
		<div data-print-content class="member-print">
			{#if service.summary}<MarkdownView value={service.summary} />
			{:else}<EmptyState
					text={new Date(service.endsAt).getTime() > Date.now()
						? m.summary_after_service()
						: m.no_summary_yet()}
				/>{/if}
		</div>
	</MemberShell>
{:catch error}
	{@const missing = error instanceof ApiError && (error.status === 404 || error.status === 400)}
	<MemberShell title={m.app_name()} signedIn={!!actor} pathname="/worship">
		<h1 class="text-2xl font-semibold">{missing ? m.page_not_found() : m.sermon_summary()}</h1>
		<BlockError
			text={missing ? m.page_not_found_message() : m.load_summary_error()}
			onretry={missing ? undefined : () => retry++}
		/>
	</MemberShell>
{/await}
