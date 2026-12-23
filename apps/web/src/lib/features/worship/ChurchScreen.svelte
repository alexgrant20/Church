<script lang="ts">
	import { goto } from '$app/navigation';
	import { base, resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import type { Me } from '$lib/api/session.svelte';
	import { ApiError } from '$lib/api/api';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { currentBranchCode } from './worship';
	import { getHome } from './public-api';

	type HomeRequest = ReturnType<typeof getHome>;
	let {
		actor,
		children,
		chooseIfMissing = true
	}: {
		actor: Me | null;
		chooseIfMissing?: boolean;
		children: Snippet<[string | null, HomeRequest | null, () => HomeRequest]>;
	} = $props();
	const code = $derived(currentBranchCode(actor));
	let branchName = $state('');

	async function load(branchCode: string) {
		const dashboard = await getHome(branchCode);
		if (code === branchCode) branchName = dashboard.branch.name;
		return dashboard;
	}

	const home = $derived.by(() => {
		const request = code ? load(code) : null;
		if (request)
			void request.catch((error: unknown) => {
				if (chooseIfMissing && !actor && error instanceof ApiError && error.status === 404)
					chooseChurch();
			});
		return request;
	});

	function chooseChurch() {
		void goto(resolve(`/choose-church?next=${page.url.pathname.slice(base.length)}`), {
			replaceState: true
		});
	}

	$effect(() => {
		if (chooseIfMissing && !code && !actor) chooseChurch();
	});
</script>

<MemberShell
	title={actor?.homeBranchName ?? (branchName || m.app_name())}
	signedIn={!!actor}
	changeChurch={!actor}
>
	{@render children(code, home, () => load(code!))}
</MemberShell>
