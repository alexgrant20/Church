<script lang="ts">
	import { announcementInput } from '@grii/shared';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { fieldError } from '$lib/utils/field-error';
	import BlockError from '$lib/components/BlockError.svelte';
	import DateField from '$lib/components/DateField.svelte';
	import MarkdownEditor from '$lib/components/MarkdownEditor.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import JointBranchesField from '../schedule/JointBranchesField.svelte';
	import type { Announcement } from './announcements';

	let {
		item,
		branchId,
		today,
		saved,
		remove
	}: {
		item: Announcement | null;
		branchId: string;
		today: string;
		saved: () => void;
		remove?: () => void;
	} = $props();
	let title = $state(''),
		body = $state(''),
		eventDate = $state(''),
		link = $state('');
	let showFrom = $state(''),
		showUntil = $state(''),
		shares = $state<string[]>([]);
	let errors = $state<FieldErrors>({}),
		busy = $state(false),
		failure = $state('');
	let form: HTMLFormElement;

	$effect.pre(() => {
		title = item?.title ?? '';
		body = item?.body ?? '';
		eventDate = item?.eventDate ?? '';
		link = item?.linkUrl ?? '';
		showFrom = item?.showFrom ?? today;
		showUntil = item?.showUntil ?? today;
		shares = item?.alsoBranches.map(({ id }) => id) ?? [];
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		errors = {};
		failure = '';
		const parsed = announcementInput.safeParse({
			title: title.trim(),
			body: body.trim(),
			eventDate: eventDate || null,
			linkUrl: link.trim() || null,
			showFrom,
			showUntil,
			alsoBranchIds: shares
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			await focusFirstInvalid(form);
			return;
		}
		busy = true;
		try {
			if (item)
				await call(
					api
						.announcements({ id: item.id })
						.patch({ ...parsed.data, updatedAt: new Date(item.updatedAt).toISOString() })
				);
			else await call(api.branches({ id: branchId }).announcements.post(parsed.data));
			toast.success(m.announcement_saved());
			saved();
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else
				failure =
					error instanceof ApiError && error.status === 409
						? fieldError(error.code)
						: m.announcement_save_error();
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}
</script>

<form bind:this={form} class="grid gap-4" novalidate onsubmit={submit}>
	<fieldset disabled={busy} class="grid min-w-0 gap-4">
		<TextField label={m.announcement_title()} bind:value={title} error={errors.title} />
		<MarkdownEditor
			label={m.announcement_text()}
			density="staff"
			bind:value={body}
			error={errors.body}
		/>
		<DateField
			label={m.announcement_event_date()}
			bind:value={eventDate}
			error={errors.eventDate}
		/>
		<TextField type="url" label={m.announcement_link()} bind:value={link} error={errors.linkUrl} />
		<div class="grid gap-3 min-[28rem]:grid-cols-2">
			<DateField label={m.announcement_show_from()} bind:value={showFrom} error={errors.showFrom} />
			<DateField
				label={m.announcement_show_until()}
				bind:value={showUntil}
				error={errors.showUntil}
			/>
		</div>
		<JointBranchesField
			label={m.announcement_also_show()}
			{branchId}
			bind:value={shares}
			error={errors.alsoBranchIds}
		/>
	</fieldset>
	{#if failure}<BlockError text={failure} onretry={() => form.requestSubmit()} />{/if}
	<div class="flex flex-wrap justify-between gap-2">
		<Button type="submit" loading={busy}>{m.save()}</Button>
		{#if remove}<Button variant="danger-outline" disabled={busy} onclick={remove}
				>{m.announcement_remove()}</Button
			>{/if}
	</div>
</form>
