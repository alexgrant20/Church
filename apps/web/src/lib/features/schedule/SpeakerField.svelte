<script lang="ts" module>
	export type SpeakerChoice = { value: string; label: string };
</script>

<script lang="ts">
	import { api, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import RemoteSearchSelect from '$lib/components/RemoteSearchSelect.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import type { FieldErrors } from '$lib/utils/form';
	import { Button } from '$lib/components/ui/button';

	let {
		staff = $bindable(null),
		visiting = $bindable(false),
		name = $bindable(''),
		church = $bindable(''),
		errors,
		clash,
		onchange
	}: {
		staff?: SpeakerChoice | null;
		visiting?: boolean;
		name?: string;
		church?: string;
		errors: FieldErrors;
		clash: string;
		onchange: () => void;
	} = $props();
	const id = $props.id();
	async function load(q: string, cursor: string | null) {
		const page = await call(
			api.speakers.get({ query: { q, cursor: cursor ?? undefined, limit: 50 } })
		);
		return {
			nextCursor: page.nextCursor,
			items: page.items.map((person) => {
				const role = person.roles.find((item) => item.role === 'pastor') ?? person.roles[0];
				const label =
					role?.role === 'pastor'
						? m.pastor()
						: role?.role === 'branch_admin'
							? m.branch_admin()
							: m.superadmin();
				return {
					value: person.personId,
					label: person.fullName,
					detail: role?.branchName
						? m.role_at_branch({ role: label, branch: role.branchName })
						: label
				};
			})
		};
	}
</script>

<fieldset class="grid min-w-0 gap-3" aria-describedby={clash ? id : undefined}>
	<Checkbox label={m.visiting_speaker()} bind:checked={visiting} {onchange} />
	{#if visiting}
		<TextField
			label={m.visiting_speaker_name()}
			bind:value={name}
			error={errors.visitingSpeakerName}
		/>
		<TextField
			label={m.visiting_speaker_church()}
			bind:value={church}
			error={errors.visitingSpeakerChurch}
		/>
	{:else}
		<RemoteSearchSelect
			label={m.speaker_label()}
			prompt={m.add_speaker()}
			bind:selected={
				() => staff,
				(next) => {
					staff = next;
					onchange();
				}
			}
			{load}
			error={errors.speakerPersonId}
		/>
		{#if staff}<div>
				<Button
					variant="tertiary"
					onclick={() => {
						staff = null;
						onchange();
					}}>{m.clear_speaker()}</Button
				>
			</div>{/if}
	{/if}
	{#if clash}<p {id} class="text-negative" role="alert">{clash}</p>{/if}
</fieldset>
