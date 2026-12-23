<script lang="ts">
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import PersonPhoto from './PersonPhoto.svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import { session } from '$lib/api/session.svelte';
	import { api, ApiError, call } from '$lib/api/api';
	import { isBaby } from '@grii/shared';
	import { formatBirthDate } from '$lib/utils/format';
	import StatusPill from '../../components/StatusPill.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import type { PersonDetail } from '$lib/features/people/person-detail';
	import TextLink from '../../components/TextLink.svelte';
	import * as Alert from '../../components/ui/alert-dialog';
	import { buttonVariants } from '../../components/ui/button';
	import * as Menu from '../../components/ui/dropdown-menu';
	import { toast } from '../../components/ui/sonner';

	let { person }: { person: PersonDetail } = $props();
	const editable = $derived(canManageBranch(session.actor?.roles ?? [], person.homeBranchId));
	const editHref = $derived('/people/' + person.id + '/edit');
	const count = $derived(person.householdMembers.length);
	const number = $derived(new Intl.NumberFormat(getLocale()));
	const phone = new MediaQuery('max-width: 640px');
	let trigger = $state<HTMLButtonElement | null>(null);
	let open = $state(false);
	let household = $state(false);
	let busy = $state(false);
	let error = $state('');
	const action = $derived(household ? m.remove_household() : m.remove_person());

	function confirmRemoval(wholeHousehold: boolean) {
		household = wholeHousehold;
		error = '';
		open = true;
	}

	async function remove() {
		if (busy) return;
		busy = true;
		error = '';
		try {
			if (household) await call(api.households({ id: person.householdId }).delete());
			else await call(api.people({ id: person.id }).delete());
		} catch (cause) {
			if (cause instanceof ApiError && cause.fields?.person === 'error_remove_staff_first')
				error = m.error_remove_staff_first();
			else if (cause instanceof ApiError && cause.status === 404)
				error = household ? m.household_not_found() : m.person_not_found();
			else error = household ? m.remove_household_error() : m.remove_person_error();
			return;
		} finally {
			busy = false;
		}
		open = false;
		toast.success(household ? m.household_removed() : m.person_removed());
		await goto(resolve('/people'));
	}
</script>

<svelte:head><title>{person.fullName}</title></svelte:head>
<header
	class="border-border flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4"
>
	<div class="flex min-w-0 flex-wrap items-start gap-4">
		{#key person.id}<PersonPhoto {person} {editable} />{/key}
		<div class="min-w-0 wrap-anywhere">
			<h1 class="text-lg font-semibold">{person.fullName}</h1>
			<p class="flex flex-wrap items-center gap-2">
				<span class="font-mono tabular-nums">{person.memberId}</span>
				{#if !person.identityMasked && !isBaby(person.birthDate)}
					<StatusPill label={m.no_identity_number()} tone="warning" />
				{/if}
			</p>
			<p class="text-muted mt-1 tabular-nums">
				{m.person_meta({
					relation: m[person.householdRelation](),
					date: formatBirthDate(person.birthDate),
					branch: person.branchName
				})}
			</p>
		</div>
	</div>
	{#if editable}
		<div class="flex shrink-0 items-center gap-2">
			{#if !phone.current}
				<TextLink href={editHref} class={buttonVariants({ variant: 'secondary' }) + ' no-underline'}
					>{m.edit()}</TextLink
				>
			{/if}
			<Menu.Root>
				<Menu.Trigger
					bind:ref={trigger}
					class="ui-icon-button"
					aria-label={m.person_actions({ name: person.fullName })}
				>
					<EllipsisVertical aria-hidden="true" />
				</Menu.Trigger>
				<Menu.Content
					align="end"
					onCloseAutoFocus={(event) => {
						if (open) event.preventDefault();
					}}
				>
					{#if phone.current}<Menu.Item>
							{#snippet child({ props })}<TextLink {...props} href={editHref}>{m.edit()}</TextLink
								>{/snippet}
						</Menu.Item>{/if}
					<Menu.Item>
						{#snippet child({ props })}
							<TextLink
								{...props}
								href={'/households/' + person.householdId + '/add?from=' + person.id}
								>{m.add_to_household()}</TextLink
							>
						{/snippet}
					</Menu.Item>
					<Menu.Item variant="destructive" onSelect={() => confirmRemoval(false)}
						>{m.remove_person()}</Menu.Item
					>
					<Menu.Item variant="destructive" onSelect={() => confirmRemoval(true)}
						>{m.remove_household()}</Menu.Item
					>
				</Menu.Content>
			</Menu.Root>
		</div>
	{/if}
</header>
<Alert.Root bind:open>
	<Alert.Content
		escapeKeydownBehavior={busy ? 'ignore' : 'close'}
		onCloseAutoFocus={(event) => {
			event.preventDefault();
			trigger?.focus();
		}}
	>
		<Alert.Title class="wrap-anywhere">
			{#if !household}{m.confirm_remove_person({ name: person.fullName })}
			{:else if count === 1}{m.confirm_remove_single_household({ name: person.fullName })}
			{:else}{m.confirm_remove_household({
					name: person.fullName,
					count: number.format(count)
				})}{/if}
		</Alert.Title>
		<Alert.Description
			>{household
				? m.remove_household_description()
				: count === 1
					? m.remove_last_person_description()
					: m.remove_description()}</Alert.Description
		>
		{#if error}<p role="alert" class="text-negative">{error}</p>{/if}
		<Alert.Footer>
			<Alert.Cancel disabled={busy}>{m.cancel()}</Alert.Cancel>
			<Alert.Action disabled={busy} aria-busy={busy} onclick={remove}>{action}</Alert.Action>
		</Alert.Footer>
	</Alert.Content>
</Alert.Root>
