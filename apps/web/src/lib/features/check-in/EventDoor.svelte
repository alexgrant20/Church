<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import Field from '$lib/components/Field.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import {
		bookedPeople,
		checkInBooked,
		lookUpDoorTicket,
		type DoorAttendee as Person,
		type DoorSession,
		type DoorTicket
	} from './event-door-api';
	import DoorAttendee from './DoorAttendee.svelte';
	import DoorTicketCard from './DoorTicketCard.svelte';
	import TicketScanner from './TicketScanner.svelte';

	let { session }: { session: DoorSession } = $props();
	const id = $props.id();
	const numbers = $derived(new Intl.NumberFormat(getLocale()));
	let input = $state<HTMLInputElement | null>(null);
	let code = $state('');
	let ticket = $state<DoorTicket>();
	let ticketError = $state('');
	let loading = $state(false);
	let name = $state('');
	let search = $state('');
	let checking = $state(false);
	let checkError = $state('');
	let count = $state<number>();
	let lookup = 0;
	const selected = new SvelteSet<string>();
	const checked = new SvelteSet<string>();

	$effect(() => {
		const term = name.trim();
		const timer = setTimeout(() => (search = term), 250);
		return () => clearTimeout(timer);
	});

	function setName(value: string) {
		name = value;
		lookup++;
		loading = false;
		ticket = undefined;
		ticketError = '';
		checkError = '';
		selected.clear();
	}

	function lookupMessage(error: unknown) {
		if (!(error instanceof ApiError)) return m.error_unexpected();
		if (error.code === 'error_wrong_event' && error.eventTitle) {
			return error.eventTitle === session.eventTitle && error.sessionName
				? m.event_door_wrong_session({ event: error.eventTitle, session: error.sessionName })
				: m.event_door_wrong_event({ event: error.eventTitle });
		}
		return error.status === 404 ? m.event_door_ticket_not_found() : fieldError(error.code);
	}

	async function find(value = code) {
		code = value.trim().toUpperCase();
		if (!code) return;
		setName('');
		search = '';
		const started = ++lookup;
		count = undefined;
		loading = true;
		try {
			const result = await lookUpDoorTicket(session.id, code);
			if (started === lookup) {
				ticket = result;
				for (const person of result.people)
					if (person.checkedIn) checked.add(person.bookingPersonId);
			}
		} catch (error) {
			if (started === lookup) ticketError = lookupMessage(error);
		} finally {
			if (started === lookup) loading = false;
		}
	}

	function toggle(id: string, picked: boolean) {
		if (picked) selected.add(id);
		else selected.delete(id);
	}

	async function checkIn() {
		if (!selected.size || checking) return;
		const ids = [...selected];
		checking = true;
		checkError = '';
		try {
			const result = await checkInBooked(session.id, ids);
			for (const id of ids) {
				checked.add(id);
				selected.delete(id);
			}
			count = result.count;
		} catch (error) {
			checkError = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			checking = false;
		}
	}
</script>

<section class="grid min-w-0 gap-4">
	<TextLink href="/door" class="inline-flex min-h-12 items-center">{m.door()}</TextLink>
	<div>
		<h1 class="text-2xl font-semibold wrap-anywhere">{session.eventTitle}</h1>
		<p class="text-muted">{session.sessionName} · {session.branchName}</p>
	</div>
	<TicketScanner oncode={find} fallback={() => input?.focus()} />
	<form
		class="grid gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void find();
		}}
	>
		<Field {id} label={m.booking_ticket_code()}>
			{#snippet children(props)}
				<Input
					{...props}
					bind:ref={input}
					bind:value={code}
					autocomplete="off"
					autocapitalize="characters"
					spellcheck={false}
				/>
			{/snippet}
		</Field>
		<Button type="submit" variant="secondary" {loading} disabled={!code.trim()}
			>{m.event_door_lookup()}</Button
		>
	</form>
	{#if ticketError}<BlockError text={ticketError} />{/if}
	{#if ticket}
		<DoorTicketCard {ticket} {attendee} {action} />
	{/if}
	<TextField type="search" label={m.event_door_search()} bind:value={() => name, setName} />
	{#if search && name.trim()}
		<InfiniteList
			load={(cursor) => bookedPeople(session.id, search, cursor)}
			key={(person) => person.bookingPersonId}
			resetKey={search}
			errorText={m.check_in_load_error()}
		>
			{#snippet list(rows)}<ul class="divide-rule m-0 list-none divide-y p-0">
					{@render rows()}
				</ul>{/snippet}
			{#snippet row(person)}{@render attendee(person, true)}{/snippet}
			{#snippet empty()}<EmptyState text={m.event_door_no_people()} />{/snippet}
		</InfiniteList>
		{#if selected.size}{@render action()}{/if}
	{/if}
	{#if checkError}<BlockError text={checkError} onretry={checkIn} />{/if}
	<p aria-live="polite">
		{#if count !== undefined}
			{count === 1
				? m.event_door_checked_one()
				: m.event_door_checked_many({ count: numbers.format(count) })}
		{/if}
	</p>
</section>

{#snippet attendee(person: Person, enabled: boolean)}
	{@const picked = selected.has(person.bookingPersonId)}
	<DoorAttendee
		{person}
		{enabled}
		{picked}
		{toggle}
		checked={person.checkedIn || checked.has(person.bookingPersonId)}
		disabled={checking || (!picked && selected.size >= 100)}
	/>
{/snippet}

{#snippet action()}
	<Button onclick={checkIn} loading={checking} disabled={!selected.size} class="min-h-14 w-full"
		>{m.event_door_select()}</Button
	>
{/snippet}
