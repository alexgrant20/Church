<script lang="ts">
	import { passwordRequestInput, registrationInput } from '@grii/shared';
	import { ZodError } from 'zod';
	import { issueFields } from '$lib/utils/form';
	import type { PageProps } from './$types';
	import { api, ApiError, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import CodeStep from '$lib/features/auth/CodeStep.svelte';
	import { currentStep, goToStep } from '$lib/features/register/step';
	import {
		emptyPerson,
		spread,
		toPayload,
		type RegisterBlock
	} from '$lib/features/register/register-draft';
	import RegisterPeople from '$lib/features/register/RegisterPeople.svelte';
	import RegisterReview from '$lib/features/register/RegisterReview.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { params }: PageProps = $props();
	const register = $derived(api.register({ token: params.token }));
	let link = $derived(call(register.get()));
	let email = $state('');
	let verified = $state(false);
	let sent = $state(false);
	let blocks = $state<RegisterBlock[]>([]);
	let formError = $state('');
	let sending = $state(false);
	let message = $state('');
	const step = $derived(currentStep());
	const stepLine = (n: number) => m.step_of({ step: String(n), total: '4' });

	// The draft lives only in this page, so a reload or a reopened link starts at the email step.
	$effect(() => {
		if ((step > 1 && !email) || (step > 2 && !verified) || (step > 4 && !sent))
			void goToStep(1, true);
	});

	async function sendCode() {
		await call(register.code.post({ email }));
	}

	async function verify(code: string) {
		await call(register.code.verify.post({ code }));
		verified = true;
		if (blocks[0]?.value.email !== email) {
			const registrant = emptyPerson();
			registrant.value.email = email;
			blocks = [registrant];
		}
		await goToStep(3);
	}

	async function send() {
		if (sending) return;
		sending = true;
		message = '';
		try {
			await call(register.post(registrationInput.parse(toPayload(blocks))));
			sent = true;
			await goToStep(5, true);
		} catch (cause) {
			const fields =
				cause instanceof ZodError
					? issueFields(cause)
					: cause instanceof ApiError
						? cause.fields
						: undefined;
			if (fields) {
				const errors = spread(fields, blocks);
				blocks.forEach((block, i) => (block.errors = errors.people[i]));
				formError = errors.form ?? '';
				await goToStep(3);
			} else message = m.send_registration_error();
		} finally {
			sending = false;
		}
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
		<CodeStep subtitle={stepLine(2)} onresend={sendCode} onverify={verify} />
	{:else if step === 3}
		<PageTitle title={m.your_household()} subtitle={stepLine(3)} />
		<RegisterPeople bind:blocks bind:formError oncontinue={() => goToStep(4)} />
	{:else if step === 4}
		<PageTitle title={m.review_registration()} subtitle={stepLine(4)} />
		<RegisterReview {blocks} busy={sending} {message} onedit={() => goToStep(3)} onsend={send} />
	{:else}
		<PageTitle title={m.registration_sent_title()} />
		<p class="mt-4">{m.registration_sent()}</p>
	{/if}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<p role="alert">{m.link_invalid()}</p>
	{:else}
		<BlockError text={m.load_link_error()} onretry={() => (link = call(register.get()))} />
	{/if}
{/await}
