<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { sermonInput } from '@grii/shared';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import BlockError from '$lib/components/BlockError.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import MarkdownEditor from '$lib/components/MarkdownEditor.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import type { Sermon } from './sermons';

	let { service }: { service: Sermon } = $props();
	let title = $state(''),
		passage = $state(''),
		summary = $state('');
	let version = $state(''),
		baseline = $state('');
	let busy = $state(false),
		failure = $state(''),
		errors = $state<FieldErrors>({});
	let leaving = $state(false);
	let destination: URL | undefined;
	let form: HTMLFormElement;
	const snapshot = $derived(JSON.stringify([title, passage, summary]));
	const dirty = $derived(snapshot !== baseline);

	$effect.pre(() => {
		const initial = [service.sermonTitle ?? '', service.biblePassage ?? '', service.summary ?? ''];
		[title, passage, summary] = initial;
		version = new Date(service.updatedAt).toISOString();
		baseline = JSON.stringify(initial);
	});

	beforeNavigate(({ cancel, to, willUnload }) => {
		if (!dirty) return;
		if (willUnload) {
			cancel();
			return;
		}
		if (to?.url) {
			cancel();
			destination = to.url;
			leaving = true;
		}
	});

	async function discard() {
		if (!destination) return;
		baseline = snapshot;
		// beforeNavigate supplies an already resolved app URL, including its query and fragment.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(destination);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		errors = {};
		failure = '';
		const parsed = sermonInput.safeParse({
			sermonTitle: title.trim() || null,
			biblePassage: passage.trim() || null,
			summary: summary.trim() || null
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			await focusFirstInvalid(form);
			return;
		}
		busy = true;
		try {
			const updated = await call(
				api.services({ id: service.id }).sermon.patch({ ...parsed.data, updatedAt: version })
			);
			version = new Date(updated.updatedAt).toISOString();
			baseline = snapshot;
			toast.success(service.status === 'published' ? m.sermon_saved() : m.sermon_draft_saved());
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else
				failure =
					error instanceof ApiError && error.status === 409
						? fieldError(error.code)
						: m.sermon_save_error();
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}
</script>

<form bind:this={form} onsubmit={submit} novalidate class="grid gap-4">
	<fieldset disabled={busy} class="grid min-w-0 gap-4">
		<TextField label={m.sermon_title()} bind:value={title} error={errors.sermonTitle} />
		<TextField label={m.bible_passage()} bind:value={passage} error={errors.biblePassage} />
		<MarkdownEditor
			label={m.sermon_summary()}
			bind:value={summary}
			density="staff"
			error={errors.summary}
		/>
	</fieldset>
	{#if failure}<BlockError text={failure} onretry={() => form.requestSubmit()} />{/if}
	<div><Button type="submit" loading={busy}>{m.save()}</Button></div>
</form>
<ConfirmAction
	bind:open={leaving}
	title={m.discard_sermon_title()}
	description={m.discard_sermon_description()}
	label={m.discard_sermon()}
	run={discard}
/>
