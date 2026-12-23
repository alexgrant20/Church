<script lang="ts">
	import { loginRequestInput, type CheckInPerson } from '@grii/shared';
	import { SvelteMap } from 'svelte/reactivity';
	import { onMount } from 'svelte';
	import { api, call } from '$lib/api/api';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Field from '$lib/components/Field.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { Input } from '$lib/components/ui/input';
	import { m } from '$lib/paraglide/messages.js';
	import DoorRow from './DoorRow.svelte';

	let { serviceId, ondone }: { serviceId: string; ondone: () => void } = $props();
	const id = $props.id();
	let input = $state<HTMLInputElement | null>(null);
	let query = $state('');
	let count = $state(0);
	let more = $state(false);
	let ready = $state(false);
	let sequence = 0;
	let pendingEnter: number | undefined;
	let first: CheckInPerson | undefined;
	const checked = new SvelteMap<string, boolean>();
	const busy = new SvelteMap<string, boolean>();
	const failed = new SvelteMap<string, boolean>();
	const searchable = $derived(
		loginRequestInput.shape.memberId.safeParse(query).success ||
			(query.match(/\p{L}/gu)?.length ?? 0) >= 3
	);
	onMount(() => {
		input?.focus();
		return () => {
			sequence++;
			pendingEnter = undefined;
		};
	});

	function update(text: string) {
		if (text === query) return;
		sequence++;
		pendingEnter = undefined;
		first = undefined;
		checked.clear();
		count = 0;
		more = false;
		ready = false;
		query = text;
	}
	function enter() {
		if (!searchable) return;
		if (!ready) pendingEnter = sequence;
		else if (first) void act(first, 'person', true);
	}
	async function load(cursor: string | null) {
		const started = sequence;
		const page = await call(
			api.door.people.get({ query: { serviceId, q: query, cursor: cursor ?? undefined } })
		);
		if (started !== sequence) return page;
		count += page.items.length;
		more = page.nextCursor !== null;
		if (cursor) return page;
		first = page.items[0];
		ready = true;
		if (pendingEnter === started) {
			pendingEnter = undefined;
			if (first) void act(first, 'person', true);
		}
		return page;
	}

	async function act(
		person: CheckInPerson,
		action: 'person' | 'family' | 'undo',
		fromEnter = false
	) {
		const { personId, householdId } = person;
		if (busy.get(personId)) return;
		const started = sequence;
		busy.set(personId, true);
		failed.delete(personId);
		try {
			if (action === 'undo') {
				await call(api.door.attendances.delete({ serviceId, personId }));
				checked.set(personId, false);
			} else {
				const result =
					action === 'family'
						? await call(api.door.families.post({ serviceId, householdId }))
						: await call(api.door.attendances.post({ serviceId, personIds: [personId] }));
				for (const id of [...result.checkedIn, ...result.alreadyCheckedIn]) checked.set(id, true);
			}
			ondone();
			if (fromEnter && started === sequence) {
				update('');
				input?.focus();
			}
		} catch {
			failed.set(personId, true);
		} finally {
			busy.delete(personId);
		}
	}
</script>

<Field {id} label={m.door_search()}>
	{#snippet children(props)}
		<Input
			{...props}
			type="search"
			bind:ref={input}
			value={query}
			oninput={(event) => update(event.currentTarget.value)}
			onkeydown={(event) => {
				if (event.key === 'Enter' && !event.isComposing) {
					event.preventDefault();
					enter();
				}
			}}
		/>
	{/snippet}
</Field>
<div aria-live="polite">
	{#if searchable && ready}<p class="text-muted">
			{more ? m.door_results_more({ count }) : m.door_results({ count })}
		</p>{/if}
</div>
{#if searchable}
	<InfiniteList
		{load}
		resetKey={query}
		key={(person) => person.personId}
		errorText={m.check_in_load_error()}
	>
		{#snippet list(rows)}<ul class="divide-rule m-0 list-none divide-y p-0">
				{@render rows()}
			</ul>{/snippet}
		{#snippet row(person)}
			<DoorRow
				{person}
				checkedIn={checked.get(person.personId) ?? person.checkedIn}
				busy={busy.get(person.personId) ?? false}
				failed={failed.get(person.personId) ?? false}
				onaction={(action) => act(person, action)}
			/>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.no_people_match()} />{/snippet}
	</InfiniteList>
{:else}<p class="text-muted">{m.door_search_minimum()}</p>{/if}
