<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { verifyCodeInput } from '@grii/shared';
	import type { z } from 'zod';
	import { api, ApiError, call } from '$lib/api/api';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import { Button } from '$lib/components/ui/button';
	import TextLink from '$lib/components/TextLink.svelte';
	import { fieldError } from '$lib/utils/field-error';
	import { getLoginChallenge } from '$lib/features/auth/login-challenge';
	import { m } from '$lib/paraglide/messages.js';
	import { session } from '$lib/api/session.svelte';
	import { landingPath } from '$lib/api/sign-out';

	const challenge = getLoginChallenge();
	let ready = $state(false);
	let verified = $state(false);
	let sending = $state(false);
	let feedback = $state('');
	let timer: ReturnType<typeof setTimeout>;

	function waitToResend() {
		ready = false;
		timer = setTimeout(() => {
			ready = true;
		}, 60_000);
	}
	onMount(() => {
		waitToResend();
		return () => clearTimeout(timer);
	});

	async function resend() {
		if (!challenge.resend || sending) return;
		sending = true;
		feedback = '';
		try {
			await challenge.resend();
			waitToResend();
			feedback = m.code_resent();
		} catch (error) {
			feedback = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			sending = false;
		}
	}

	async function submit(input: z.output<typeof verifyCodeInput>) {
		if (!verified) {
			await call(api.auth.login.verify.post(input));
			verified = true;
			challenge.resend = null;
		}
		await session.load();
		const path = landingPath(session.actor?.roles ?? []);
		await goto(resolve(...([path] as ['/people'] | ['/my-services'] | ['/'])));
	}
</script>

<AuthForm
	title={m.verify_email_code()}
	subtitle={m.sign_in_code_hint()}
	fields={['code']}
	schema={verifyCodeInput}
	action={m.sign_in()}
	{submit}
	disabled={sending}
>
	{#snippet links(busy)}
		{#if ready && challenge.resend}
			<Button
				variant="tertiary"
				class="underline"
				onclick={resend}
				loading={sending}
				disabled={busy}>{m.resend_code()}</Button
			>
		{:else if verified}
			<TextLink href="/login">{m.back_to_sign_in()}</TextLink>
		{:else if ready}
			<TextLink href="/login">{m.request_new_code()}</TextLink>
		{/if}
	{/snippet}
</AuthForm>
{#if feedback}<p role="status" class="text-muted mt-3">{feedback}</p>{/if}
