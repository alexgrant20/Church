<script lang="ts">
	import { passwordRequestInput } from '@grii/shared';
	import type { PageProps } from './$types';
	import { api, ApiError, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import CodeStep from '$lib/features/auth/CodeStep.svelte';
	import { currentStep, goToStep } from '$lib/features/register/step';
	import { m } from '$lib/paraglide/messages.js';

	let { params }: PageProps = $props();
	const register = $derived(api.register({ token: params.token }));
	let link = $derived(call(register.get()));
	let email = $state('');
	let verified = $state(false);
	const step = $derived(currentStep());
	const stepLine = (n: number) => m.step_of({ step: String(n), total: '4' });

	// The draft lives only in this page, so a reload or a reopened link starts at the email step.
	$effect(() => {
		if ((step > 1 && !email) || (step > 2 && !verified)) void goToStep(1, true);
	});

	async function sendCode() {
		await call(register.code.post({ email }));
	}
</script>

{#await link}
	<div role="status" aria-label={m.loading()}><Skeleton class="h-8 w-2/3" /></div>
{:then { branchName }}
	{#if step === 1}
		<AuthForm
			title={m.register_with({ branch: branchName })}
			subtitle={stepLine(1)}
			fields={['email']}
			values={{ email }}
			schema={passwordRequestInput}
			action={m.send_code()}
			submit={async (input) => {
				email = input.email;
				verified = false;
				await sendCode();
				await goToStep(2);
			}}
		/>
	{:else if step === 2}
		<CodeStep
			subtitle={stepLine(2)}
			onresend={sendCode}
			onverify={async (code) => {
				await call(register.code.verify.post({ code }));
				verified = true;
				await goToStep(3);
			}}
		/>
	{:else}
		<PageTitle title={m.your_household()} subtitle={stepLine(3)} />
	{/if}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<p role="alert">{m.link_invalid()}</p>
	{:else}
		<BlockError text={m.load_link_error()} onretry={() => (link = call(register.get()))} />
	{/if}
{/await}
