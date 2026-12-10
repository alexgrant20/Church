<script lang="ts">
	import { expectedWalkInsInput } from '@grii/shared';
	import { api, call } from '$lib/api/api';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import PersonPicker from '$lib/features/people/PersonPicker.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let {
		serviceId,
		expected,
		ondone
	}: { serviceId: string; expected: number | null; ondone: () => void } = $props();
	let personId = $state('');
	let picker = $state(0);
	let count = $derived(expected === null ? '' : String(expected));
	let busy = $state(false);
	let problem = $state('');
	let invalid = $state<string>();
	async function save(action: 'person' | 'expected') {
		if (busy) return;
		invalid = undefined;
		problem = '';
		const parsed = expectedWalkInsInput.safeParse({ count: count.trim() ? Number(count) : NaN });
		if (action === 'expected' && !parsed.success) {
			invalid = 'error_invalid';
			return;
		}
		busy = true;
		try {
			const service = api.services({ id: serviceId });
			if (action === 'person') {
				await call(service.attendance.post({ personIds: [personId] }));
				personId = '';
				picker++;
			} else if (parsed.success) await call(service['expected-walk-ins'].put(parsed.data));
			toast.success(m.saved());
			ondone();
		} catch {
			problem = m.check_in_save_error();
		} finally {
			busy = false;
		}
	}
</script>

<div class="flex flex-wrap items-end gap-4">
	<form
		class="flex flex-wrap items-end gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void save('person');
		}}
	>
		{#key picker}<PersonPicker {serviceId} onchange={(id) => (personId = id)} />{/key}
		<Button type="submit" variant="secondary" disabled={!personId || busy}
			>{m.attendance_add()}</Button
		>
	</form>
	{#if expected !== null}
		<form
			class="flex flex-wrap items-end gap-2"
			onsubmit={(event) => {
				event.preventDefault();
				void save('expected');
			}}
		>
			<TextField label={m.expected_walk_ins()} bind:value={count} error={invalid} />
			<Button type="submit" variant="secondary" disabled={busy}>{m.save()}</Button>
		</form>
	{/if}
	{#if problem}<p role="alert" class="text-negative basis-full">{problem}</p>{/if}
</div>
