<script lang="ts">
	import { z } from 'zod';
	import { api, call } from '$lib/api/api';
	import { formatHistoryDate, personValue } from '$lib/utils/format';
	import { m } from '$lib/paraglide/messages.js';
	import { personLabels } from '$lib/features/people/person-detail';
	import EmptyState from './EmptyState.svelte';
	import InfiniteList from './InfiniteList.svelte';

	let { id }: { id: string } = $props();
	// Identity numbers are never stored in history, only that they changed.
	const changes = z.record(
		z.string(),
		z.union([
			z.object({ before: z.string().nullable(), after: z.string().nullable() }),
			z.object({ changed: z.literal(true) })
		])
	);

	function changeLines(actor: string, diff: unknown) {
		const fields = changes.parse(diff);
		return Object.entries(personLabels).flatMap(([key, label]) => {
			const change = fields[key];
			if (!change) return [];
			if ('changed' in change) return [m.identity_changed({ actor })];
			const field = key as keyof typeof personLabels;
			return [
				m.history_changed({
					actor,
					field: label(),
					before: personValue(field, change.before),
					after: personValue(field, change.after)
				})
			];
		});
	}

	const events: Record<string, (inputs: { actor: string }) => string> = {
		'person.created': m.history_created,
		'person.photo_set': m.history_photo_set,
		'person.photo_removed': m.history_photo_removed
	};

	function lines(actor: string, action: string, diff: unknown) {
		if (Object.hasOwn(events, action)) return [events[action]({ actor })];
		const changed = changeLines(actor, diff);
		return changed.length ? changed : [m.history_other({ actor })];
	}

	async function load(cursor: string | null) {
		const { items, nextCursor } = await call(
			api.people({ id }).history.get({
				query: { cursor: cursor ?? undefined }
			})
		);
		return {
			nextCursor,
			items: items.map((entry) => {
				const actor = entry.actorName ?? m.history_system();
				return {
					id: entry.id,
					date: new Date(entry.createdAt),
					lines: lines(actor, entry.action, entry.diff)
				};
			})
		};
	}
</script>

<InfiniteList {load} key={(entry) => entry.id} resetKey={id} errorText={m.load_history_error()}>
	{#snippet list(rows)}<ol aria-label={m.history()} class="m-0 list-none p-0">
			{@render rows()}
		</ol>{/snippet}
	{#snippet row(entry)}
		<li class="border-rule grid gap-x-4 gap-y-1 border-b py-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
			<time datetime={entry.date.toISOString()} class="text-muted text-xs"
				>{formatHistoryDate(entry.date)}</time
			>
			<div class="grid gap-1 wrap-anywhere">
				{#each entry.lines as line (line)}<p>{line}</p>{/each}
			</div>
		</li>
	{/snippet}
	{#snippet empty()}
		<EmptyState
			text={m.no_person_history()}
			action={{ label: m.edit_person(), href: '/people/' + id + '/edit' }}
		/>
	{/snippet}
</InfiniteList>
