<script lang="ts">
	import { onMount } from 'svelte';
	import { verifyCodeInput } from '@grii/shared';
	import { ApiError } from '$lib/api/api';
	import { fieldError } from '$lib/utils/field-error';
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from '../../components/ui/button';
	import AuthForm from './AuthForm.svelte';

	let {
		subtitle,
		onverify,
		onresend
	}: {
		subtitle: string;
		onverify: (code: string) => Promise<void>;
		onresend: () => Promise<void>;
	} = $props();
	let ready = $state(false);
	let sending = $state(false);
	let feedback = $state('');
	let timer: ReturnType<typeof setTimeout>;

	function waitToResend() {
		ready = false;
		timer = setTimeout(() => (ready = true), 60_000);
	}
	onMount(() => {
		waitToResend();
		return () => clearTimeout(timer);
	});

	async function resend() {
		if (sending) return;
		sending = true;
		feedback = '';
		try {
			await onresend();
			waitToResend();
			feedback = m.code_resent();
		} catch (error) {
			feedback = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			sending = false;
		}
	}
</script>

<AuthForm
	title={m.verify_email_code()}
	{subtitle}
	fields={['code']}
	schema={verifyCodeInput}
	action={m.continue_action()}
	submit={({ code }) => onverify(code)}
	disabled={sending}
>
	{#snippet links(busy)}
		{#if ready}
			<Button
				variant="tertiary"
				class="underline"
				onclick={resend}
				loading={sending}
				disabled={busy}>{m.resend_code()}</Button
			>
		{/if}
	{/snippet}
</AuthForm>
<p class="text-muted mt-4">{m.no_code_help()}</p>
{#if feedback}<p role="status" class="text-muted mt-3">{feedback}</p>{/if}
