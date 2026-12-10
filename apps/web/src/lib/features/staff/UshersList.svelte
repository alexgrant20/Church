<script lang="ts">
	import { api, call } from '$lib/api/api';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import GrantUsherForm from './GrantUsherForm.svelte';

	let { branchId }: { branchId: string } = $props();
	let open = $state(false);
	let revision = $state(0);
	let removing = $state(false);
	let target = $state<{ roleId: string; fullName: string }>();
	const load = (cursor: string | null) =>
		call(api.ushers.get({ query: { branchId, cursor: cursor ?? undefined, limit: 50 } }));
	async function remove() {
		if (!target) return;
		await call(api.staff.roles({ id: target.roleId }).delete());
		revision++;
		toast.success(m.role_removed());
	}
</script>

<div class="grid justify-items-start gap-3">
	<Button onclick={() => (open = true)}>{m.add_usher()}</Button>
	<div class="w-full">
		<InfiniteList
			{load}
			resetKey={revision}
			key={(row) => row.roleId}
			errorText={m.ushers_load_error()}
		>
			{#snippet list(rows)}<ul class="divide-rule divide-y">{@render rows()}</ul>{/snippet}
			{#snippet row(person)}
				<li class="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2">
					<div class="min-w-0 wrap-anywhere">
						<p class="font-medium">{person.fullName}</p>
						<p class="text-muted font-mono text-xs">{person.memberId}</p>
						{#if person.email}<p class="text-muted text-xs">{person.email}</p>{/if}
					</div>
					<Button
						variant="tertiary"
						onclick={() => {
							target = person;
							removing = true;
						}}>{m.remove_usher()}</Button
					>
				</li>
			{/snippet}
			{#snippet empty()}<EmptyState text={m.no_ushers()} />{/snippet}
		</InfiniteList>
	</div>
</div>
<GrantUsherForm {branchId} bind:open ondone={() => revision++} />
<ConfirmAction
	bind:open={removing}
	title={m.remove_usher_title({ name: target?.fullName ?? '' })}
	label={m.remove_usher()}
	run={remove}
/>
