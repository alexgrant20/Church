<script lang="ts">
	import { ApiError } from '$lib/api/api';
	import type { Me } from '$lib/api/session.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import PrintHeader from '$lib/components/PrintHeader.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import BulletinContent from './BulletinContent.svelte';
	import PageActions from './PageActions.svelte';
	import { bulletinWeek } from './bulletin-week';
	import { getBulletin } from './public-api';
	import { chooseBranch } from './worship';

	let { actor, code }: { actor: Me | null; code: string } = $props();
	let bulletin = $state<Awaited<ReturnType<typeof getBulletin>> | null>(null);
	let failure = $state<'missing' | 'load' | null>(null);
	let revision = $state(0);
	const headings = [m.bulletin_services, m.bulletin_announcements, m.bulletin_recent_summaries];
	const week = $derived(bulletin ? bulletinWeek(bulletin.week) : '');

	$effect(() => {
		void revision;
		bulletin = null;
		failure = null;
		let active = true;
		const guest = !actor;
		void getBulletin(code).then(
			(value) => {
				if (!active) return;
				if (guest) chooseBranch(value.branch.code);
				bulletin = value;
			},
			(error: unknown) => {
				if (active)
					failure = error instanceof ApiError && error.status === 404 ? 'missing' : 'load';
			}
		);
		return () => {
			active = false;
		};
	});
</script>

<svelte:head><title>{m.bulletin_title()}</title></svelte:head>

<MemberShell title={bulletin?.branch.name ?? m.app_name()} signedIn={!!actor} pathname="/worship">
	{#if bulletin}
		<PrintHeader branchName={bulletin.branch.name} subtitle={m.bulletin_print_title({ week })} />
	{/if}
	<header data-no-print class="mb-6 grid gap-3">
		<h1 class="text-2xl font-semibold">
			{failure === 'missing' ? m.page_not_found() : m.bulletin_title()}
		</h1>
		{#if bulletin}
			<p class="text-muted tabular-nums"><small>{week}</small></p>
			<PageActions title={m.bulletin_title()} />
		{/if}
	</header>
	{#if bulletin}
		<BulletinContent {bulletin} />
	{:else if failure === 'missing'}
		<BlockError text={m.page_not_found_message()} />
	{:else}
		<div class="grid gap-6">
			{#each headings as heading (heading)}
				<section class="grid gap-3">
					<h2 class="text-xl font-semibold">{heading()}</h2>
					{#if failure}<BlockError text={m.load_bulletin_error()} onretry={() => revision++} />
					{:else}<SkeletonRows rows={2} columns={['minmax(0, 1fr)']} />{/if}
				</section>
			{/each}
		</div>
	{/if}
</MemberShell>
