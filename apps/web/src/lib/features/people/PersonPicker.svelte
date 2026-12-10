<script lang="ts">
	import { Combobox } from 'bits-ui';
	import { tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { api, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import Field from '../../components/Field.svelte';
	import InfiniteList from '../../components/InfiniteList.svelte';
	import SkeletonRows from '../../components/SkeletonRows.svelte';
	import * as Sheet from '../../components/ui/sheet';

	let {
		branchId,
		serviceId,
		error,
		onchange
	}: {
		branchId?: string;
		/** Search the whole church for this service's attendance instead of the branch register. */
		serviceId?: string;
		error?: string;
		onchange: (id: string) => void;
	} = $props();
	const id = $props.id();
	const phone = new MediaQuery('max-width: 640px');
	let sheet = $state(false);
	let open = $state(false);
	let selectedId = $state('');
	let selectedName = $state('');
	let input: HTMLInputElement | null = $state(null);
	let search = $state('');
	let query = $state('');

	$effect(() => {
		const next = search.trim();
		const timer = setTimeout(() => (query = next), 250);
		return () => clearTimeout(timer);
	});

	function edit(text: string) {
		search = text;
		open = true;
		if (!phone.current && selectedId) {
			selectedName = selectedId = '';
			onchange('');
		}
	}

	async function choose(value: string) {
		selectedId = value;
		onchange(value);
		// Bits UI writes the selected option's label into its input after the value callback.
		await tick();
		selectedName = input?.value ?? '';
		search = query = '';
		sheet = false;
	}

	type Page = {
		items: { id: string; fullName: string; branchName: string }[];
		nextCursor: string | null;
	};

	async function load(cursor: string | null): Promise<Page> {
		if (!serviceId)
			return call(
				api.people.get({ query: { branchId, q: query, cursor: cursor ?? undefined, limit: 50 } })
			);
		// The church-wide search refuses names under 3 letters; a Member ID has digits.
		if ((query.match(/\p{L}/gu)?.length ?? 0) < 3 && !/\d/.test(query))
			return { items: [], nextCursor: null };
		const page = await call(
			api.services({ id: serviceId }).attendance.search.get({
				query: { q: query, cursor: cursor ?? undefined }
			})
		);
		const items = page.items.map(({ personId, fullName, homeBranchName }) => ({
			id: personId,
			fullName,
			branchName: homeBranchName
		}));
		return { items, nextCursor: page.nextCursor };
	}
</script>

{#snippet searchField()}
	<Field id={id + '-search'} label={m.person()} {error}>
		{#snippet children(props)}
			<Combobox.Root
				type="single"
				value={sheet ? '' : selectedId}
				bind:open
				allowDeselect={false}
				onValueChange={choose}
			>
				<Combobox.Input
					{...props}
					bind:ref={input}
					defaultValue={sheet ? '' : selectedName}
					aria-controls={open ? id + '-results' : undefined}
					aria-required="true"
					autocomplete="off"
					maxlength={255}
					class="ui-control w-full"
					onclick={() => (open = true)}
					oninput={(event) => edit(event.currentTarget.value)}
				/>
				<Combobox.ContentStatic id={id + '-results'} class="ui-popup max-h-52">
					{#if search.trim() !== query}
						<SkeletonRows rows={2} columns={['1fr']} />
					{:else}
						<InfiniteList
							{load}
							key={(person) => person.id}
							resetKey={query}
							errorText={m.load_people_list_error()}
						>
							{#snippet row(person)}
								<Combobox.Item
									value={person.id}
									label={person.fullName}
									class="ui-option grid cursor-pointer gap-0 px-2 py-1.5 wrap-anywhere"
								>
									<div>{person.fullName}<small class="block">{person.branchName}</small></div>
								</Combobox.Item>
							{/snippet}
							{#snippet empty()}<p class="p-2">{m.no_people_match()}</p>{/snippet}
						</InfiniteList>
					{/if}
				</Combobox.ContentStatic>
			</Combobox.Root>
		{/snippet}
	</Field>
{/snippet}

{#if phone.current}
	<Sheet.Root
		bind:open={sheet}
		onOpenChange={(next) => {
			open = next;
			search = query = '';
		}}
	>
		<Field id={id + '-trigger'} label={m.person()} {error}>
			{#snippet children(props)}
				<Sheet.Trigger {...props} class="ui-control w-full justify-start">
					{selectedName || m.choose_person()}
				</Sheet.Trigger>
			{/snippet}
		</Field>
		<Sheet.Content class="person-picker-sheet" aria-describedby={undefined}>
			<Sheet.Title class="pr-8">{m.choose_person()}</Sheet.Title>
			{@render searchField()}
		</Sheet.Content>
	</Sheet.Root>
{:else}
	{@render searchField()}
{/if}

<style>
	:global(.ui-sheet.person-picker-sheet) {
		inset: 0;
		height: 100dvh;
		max-height: none;
		align-content: start;
		border-radius: 0;
	}
	:global(.person-picker-sheet .ui-popup) {
		max-height: 65dvh;
	}
</style>
