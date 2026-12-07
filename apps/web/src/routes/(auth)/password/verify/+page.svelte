<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { passwordSetInput } from '@grii/shared';
	import type { z } from 'zod';
	import { api, call } from '$lib/api/api';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { toast } from '$lib/components/ui/sonner';
	import { session } from '$lib/api/session.svelte';
	import { m } from '$lib/paraglide/messages.js';

	async function submit(input: z.output<typeof passwordSetInput>) {
		await call(api.auth.password.verify.post(input));
		session.clear();
		toast.success(m.password_updated());
		await goto(resolve('/login'));
	}
</script>

<AuthForm
	title={m.set_password()}
	subtitle={m.password_code_hint()}
	fields={['code', 'newPassword']}
	schema={passwordSetInput}
	action={m.set_password()}
	{submit}
>
	{#snippet links()}<TextLink href="/login">{m.back_to_sign_in()}</TextLink>{/snippet}
</AuthForm>
