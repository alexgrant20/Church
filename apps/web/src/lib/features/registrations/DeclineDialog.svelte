<script lang="ts">
	import { declineInput } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import Field from '../../components/Field.svelte';
	import * as Alert from '../../components/ui/alert-dialog';

	let {
		open = $bindable(false),
		title,
		action,
		ondecline
	}: {
		open: boolean;
		title: string;
		action: string;
		ondecline: (reason: string) => Promise<string | void>;
	} = $props();
	let reason = $state('');
	let error = $state('');
	let message = $state('');
	let busy = $state(false);

	async function submit(event: Event) {
		event.preventDefault();
		if (busy) return;
		const parsed = declineInput.safeParse({ reason });
		if (!parsed.success) {
			error = parsed.error.issues[0].message;
			return;
		}
		busy = true;
		message = (await ondecline(parsed.data.reason)) ?? '';
		busy = false;
		if (!message) {
			open = false;
			reason = '';
		}
	}
</script>

<Alert.Root bind:open>
	<Alert.Content escapeKeydownBehavior={busy ? 'ignore' : 'close'}>
		<Alert.Title class="wrap-anywhere">{title}</Alert.Title>
		<Field id="decline-reason" label={m.reason()} description={m.reason_hint()} {error}>
			{#snippet children(props)}
				<textarea
					{...props}
					class="ui-control w-full resize-y"
					rows="4"
					maxlength="1000"
					required
					bind:value={reason}
					oninput={() => (error = '')}></textarea>
			{/snippet}
		</Field>
		{#if message}<p role="alert" class="text-negative">{message}</p>{/if}
		<Alert.Footer>
			<Alert.Cancel disabled={busy}>{m.cancel()}</Alert.Cancel>
			<Alert.Action disabled={busy} aria-busy={busy} onclick={submit}>{action}</Alert.Action>
		</Alert.Footer>
	</Alert.Content>
</Alert.Root>
