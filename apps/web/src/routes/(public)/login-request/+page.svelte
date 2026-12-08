<script lang="ts">
	import { loginRequestInput, passwordRequestInput } from '@grii/shared';
	import { today } from '@internationalized/date';
	import { api, ApiError, call } from '$lib/api/api';
	import DateField from '$lib/components/DateField.svelte';
	import Field from '$lib/components/Field.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import AuthForm from '$lib/features/auth/AuthForm.svelte';
	import CodeStep from '$lib/features/auth/CodeStep.svelte';
	import { currentStep, goToStep } from '$lib/features/register/step';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';

	const requests = api['login-requests'];
	let email = $state('');
	let verified = $state(false);
	let sent = $state(false);
	let memberId = $state('GRII-');
	let birthDate = $state('');
	let errors = $state<FieldErrors>({});
	let message = $state('');
	let busy = $state(false);
	let form = $state<HTMLFormElement>();
	const step = $derived(currentStep());
	const stepLine = (n: number) => m.step_of({ step: String(n), total: '3' });

	// The answers live only in this page, so a reload starts again at the email step.
	$effect(() => {
		if ((step > 1 && !email) || (step > 2 && !verified) || (step > 3 && !sent))
			void goToStep(1, true);
	});

	async function sendCode() {
		await call(requests.code.post({ email }));
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		const parsed = loginRequestInput.safeParse({ memberId, birthDate });
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			if (form) await focusFirstInvalid(form);
			return;
		}
		busy = true;
		message = '';
		try {
			// The reply is the same whether or not the details match a person.
			await call(requests.post(parsed.data));
			sent = true;
			await goToStep(4, true);
		} catch (cause) {
			message = fieldError(cause instanceof ApiError ? cause.code : 'error_unexpected');
		} finally {
			busy = false;
		}
	}
</script>

{#if step === 1}
	<AuthForm
		title={m.request_login()}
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
			await call(requests.code.verify.post({ code }));
			verified = true;
			await goToStep(3);
		}}
	/>
{:else if step === 3}
	<PageTitle title={m.request_login_details()} subtitle={stepLine(3)} />
	<form bind:this={form} method="post" novalidate onsubmit={submit} class="mt-6 grid gap-5">
		<Field id="member-id" label={m.member_id()} error={errors.memberId}>
			{#snippet children(props)}
				<Input
					{...props}
					class="font-mono tabular-nums"
					autocapitalize="characters"
					autocomplete="off"
					required
					bind:value={memberId}
					oninput={() => delete errors.memberId}
				/>
			{/snippet}
		</Field>
		<DateField
			label={m.birth_date()}
			max={today('Asia/Jakarta').toString()}
			error={errors.birthDate}
			bind:value={birthDate}
		/>
		{#if message}<p role="alert" class="text-negative">{message}</p>{/if}
		<Button type="submit" class="min-h-14 w-full" loading={busy} disabled={busy}
			>{m.send_request()}</Button
		>
	</form>
{:else}
	<PageTitle title={m.request_sent_title()} />
	<p class="mt-4">{m.login_request_sent()}</p>
	<p class="mt-3">{m.login_request_forgot_email()}</p>
{/if}
