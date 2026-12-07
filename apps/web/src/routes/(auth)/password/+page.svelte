<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { passwordRequestInput } from '@grii/shared';
	import type { z } from 'zod';
	import { api, call } from '$lib/api/api';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';

	async function submit(input: z.output<typeof passwordRequestInput>) {
		await call(api.auth.password.post(input));
		await goto(resolve('/password/verify'));
	}
</script>

<AuthForm
	title={m.set_or_reset_password()}
	subtitle={m.password_request_hint()}
	fields={['email']}
	schema={passwordRequestInput}
	action={m.send_code()}
	{submit}
>
	{#snippet links()}<TextLink href="/login">{m.back_to_sign_in()}</TextLink>{/snippet}
</AuthForm>
