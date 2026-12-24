<script lang="ts">
	import { MediaQuery, SvelteSet } from 'svelte/reactivity';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { session } from '$lib/api/session.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import * as Tabs from '$lib/components/ui/tabs';
	import { pending } from '$lib/features/registrations/pending.svelte';
	import LinkPanel from '$lib/features/registrations/LinkPanel.svelte';
	import LoginRequestRow from '$lib/features/registrations/LoginRequestRow.svelte';
	import QueueRow from '$lib/features/registrations/QueueRow.svelte';
	import { loginRequestPage, registrationPage } from '$lib/features/registrations/registrations';
	import { m } from '$lib/paraglide/messages.js';

	const phone = new MediaQuery('max-width: 640px');
	const branchId = $derived(session.currentBranchId);
	const done = new SvelteSet<string>();
	let loginRevision = $state(0);
	const queueColumns = $derived([
		{ label: m.name(), width: phone.current ? undefined : '40%' },
		...(phone.current ? [] : [{ label: m.kind() }, { label: m.people() }, { label: m.submitted() }])
	]);
	const loginColumns = $derived([
		{ label: m.name() },
		...(phone.current ? [] : [{ label: m.requested_email() }]),
		{ label: m.actions(), hiddenLabel: true }
	]);

	const withCount = (label: string, count: number) =>
		count ? m.label_count({ label, count }) : label;

	function decided(id: string) {
		done.add(id);
		void pending.refresh();
	}

	function reloadLogins() {
		loginRevision++;
		void pending.refresh();
	}

	// The tab lives in ?tab= so a reload or a shared link opens the same list.
	let tab = $state(
		page.url.searchParams.get('tab') === 'login-requests' ? 'login-requests' : 'registrations'
	);
	function choose(next: string) {
		tab = next;
		const url = new URL(page.url);
		if (next === 'login-requests') url.searchParams.set('tab', next);
		else url.searchParams.delete('tab');
		// Only the query string of this page changes; resolve() cannot add one.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(url, page.state);
	}
</script>

<svelte:head><title>{m.registrations()}</title></svelte:head>
<PageTitle title={m.registrations()} subtitle={session.currentBranchName ?? m.all_branches()} />
<div class="mt-6"><LinkPanel /></div>

<Tabs.Root value={tab} onValueChange={choose} class="mt-6">
	<Tabs.List aria-label={m.registrations()}>
		<Tabs.Trigger value="registrations"
			>{withCount(m.registrations(), pending.registrations)}</Tabs.Trigger
		>
		<Tabs.Trigger value="login-requests"
			>{withCount(m.login_requests(), pending.loginRequests)}</Tabs.Trigger
		>
	</Tabs.List>
	<Tabs.Content value="registrations">
		<InfiniteList
			load={(cursor) => registrationPage(cursor, branchId)}
			key={(item) => item.id}
			resetKey={branchId}
			errorText={m.load_registrations_error()}
			columns={queueColumns.map((column) => column.width ?? 'minmax(0, 1fr)')}
		>
			{#snippet list(rows)}<DataTable
					label={m.registrations()}
					columns={queueColumns}
					children={rows}
				/>{/snippet}
			{#snippet row(item)}<QueueRow {item} phone={phone.current} />{/snippet}
			{#snippet empty()}<EmptyState text={m.no_registrations()} />{/snippet}
		</InfiniteList>
	</Tabs.Content>
	<Tabs.Content value="login-requests">
		<InfiniteList
			load={(cursor) => loginRequestPage(cursor, branchId)}
			key={(item) => item.id}
			resetKey={[branchId, loginRevision].join()}
			errorText={m.load_login_requests_error()}
			columns={loginColumns.map(() => 'minmax(0, 1fr)')}
		>
			{#snippet list(rows)}<DataTable
					label={m.login_requests()}
					columns={loginColumns}
					children={rows}
				/>{/snippet}
			{#snippet row(item)}
				{#if !done.has(item.id)}
					<LoginRequestRow {item} phone={phone.current} ondone={decided} onstale={reloadLogins} />
				{/if}
			{/snippet}
			{#snippet empty()}<EmptyState text={m.no_login_requests()} />{/snippet}
		</InfiniteList>
	</Tabs.Content>
</Tabs.Root>
