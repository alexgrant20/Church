<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { loginInput } from '@grii/shared';
	import type { z } from 'zod';
	import { api, call } from '$lib/api/api';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { getLoginChallenge } from '$lib/features/auth/login-challenge';
	import { m } from '$lib/paraglide/messages.js';

	const challenge = getLoginChallenge();
	challenge.resend = null;

	async function submit(input: z.output<typeof loginInput>) {
		const send = () => call(api.auth.login.post(input));
		await send();
		challenge.resend = send;
		await goto(resolve('/login/verify'));
	}
</script>

<AuthForm
	title={m.staff_sign_in()}
	fields={['email', 'password']}
	schema={loginInput}
	action={m.continue_action()}
	{submit}
>
	{#snippet links()}
		<TextLink href="/password">{m.set_or_reset_password()}</TextLink>
		<TextLink href="/login-request">{m.no_email_request_login()}</TextLink>
	{/snippet}
</AuthForm>
