<script lang="ts" generics="T">
	import { tick, type Snippet } from 'svelte';
	import type { ZodType } from 'zod';
	import { ApiError } from '$lib/api/api';
	import { fieldError } from '$lib/utils/field-error';
	import PageTitle from '../../components/PageTitle.svelte';
	import AuthField, { type AuthFieldKind } from './AuthField.svelte';
	import { Button } from '../../components/ui/button';

	let {
		title,
		subtitle,
		fields,
		schema,
		action,
		submit,
		links,
		values,
		disabled = false
	}: {
		title: string;
		subtitle?: string;
		fields: AuthFieldKind[];
		schema: ZodType<T>;
		action: string;
		submit: (data: T) => Promise<void>;
		links?: Snippet<[boolean]>;
		values?: Partial<Record<AuthFieldKind, string>>;
		disabled?: boolean;
	} = $props();
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let message = $state('');

	async function onsubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		if (busy || disabled) return;
		const form = event.currentTarget;
		const parsed = schema.safeParse(Object.fromEntries(new FormData(form)));
		errors = {};
		message = '';
		busy = true;
		try {
			if (parsed.success) {
				await submit(parsed.data);
			} else {
				for (const issue of parsed.error.issues) errors[issue.path.join('.')] ??= issue.message;
			}
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else if (error instanceof ApiError && error.code === 'error_code_invalid')
				errors.code = error.code;
			else message = error instanceof ApiError ? error.code : 'error_unexpected';
		} finally {
			busy = false;
		}
		await tick();
		form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}
</script>

<svelte:head><title>{title}</title></svelte:head>
<PageTitle {title} {subtitle} />
<form method="post" novalidate {onsubmit} class="mt-6 grid gap-5">
	{#each fields as kind (kind)}
		<AuthField
			{kind}
			value={values?.[kind]}
			error={errors[kind === 'newPassword' ? 'password' : kind]}
		/>
	{/each}
	{#if message}<p role="alert" class="text-negative">{fieldError(message)}</p>{/if}
	<div class="grid justify-items-start gap-4">
		<Button type="submit" class="min-h-14 w-full" loading={busy} {disabled}>{action}</Button>
		{@render links?.(busy)}
	</div>
</form>
