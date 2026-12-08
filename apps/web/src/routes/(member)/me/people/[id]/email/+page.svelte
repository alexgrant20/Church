<script lang="ts">
	import { passwordRequestInput } from '@grii/shared';
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api, call } from '$lib/api/api';
	import TextLink from '$lib/components/TextLink.svelte';
	import { toast } from '$lib/components/ui/sonner';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import CodeStep from '$lib/features/auth/CodeStep.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { params }: PageProps = $props();
	const person = $derived(api.me.people({ id: params.id }));
	let email = $state('');
	let sent = $state(false);
	const stepLine = (step: number) => m.step_of({ step: String(step), total: '2' });

	async function sendCode() {
		await call(person.email.code.post({ email }));
	}
</script>

<TextLink href={'/me/people/' + params.id + '/edit'} class="mb-3 inline-block"
	>{m.cancel()}</TextLink
>
{#if !sent}
	<AuthForm
		title={m.change_email()}
		subtitle={stepLine(1)}
		fields={['email']}
		values={{ email }}
		schema={passwordRequestInput}
		action={m.send_code()}
		submit={async (input) => {
			email = input.email;
			await sendCode();
			sent = true;
		}}
	/>
{:else}
	<CodeStep
		subtitle={stepLine(2)}
		onresend={sendCode}
		onverify={async (code) => {
			await call(person.email.post({ code }));
			toast.success(m.email_saved());
			await goto(resolve('/(member)/me/people/[id]', { id: params.id }));
		}}
	/>
{/if}
