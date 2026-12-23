<script lang="ts">
	import Bold from '@lucide/svelte/icons/bold';
	import Italic from '@lucide/svelte/icons/italic';
	import Heading from '@lucide/svelte/icons/heading';
	import List from '@lucide/svelte/icons/list';
	import ListOrdered from '@lucide/svelte/icons/list-ordered';
	import Quote from '@lucide/svelte/icons/quote';
	import { tick } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';
	import Field from './Field.svelte';
	import MarkdownView from './MarkdownView.svelte';
	import { applyToolbar, pasteMarkdown, type ToolbarAction } from './markdown';
	import { Button } from './ui/button';

	let {
		value = $bindable(),
		label,
		density,
		error
	}: {
		value: string;
		label: string;
		density: 'staff' | 'member';
		error?: string;
	} = $props();

	const id = $props.id();
	let textarea: HTMLTextAreaElement;
	let preview = $state(false);
	const actions = [
		{ action: 'bold', text: m.markdown_bold, icon: Bold },
		{ action: 'italic', text: m.markdown_italic, icon: Italic },
		{ action: 'heading', text: m.markdown_heading, icon: Heading },
		{ action: 'bullet', text: m.markdown_bullet, icon: List },
		{ action: 'ordered', text: m.markdown_ordered, icon: ListOrdered },
		{ action: 'quote', text: m.markdown_quote, icon: Quote }
	] as const;

	async function apply(action: ToolbarAction) {
		const result = applyToolbar(value, [textarea.selectionStart, textarea.selectionEnd], action);
		value = result.text;
		await tick();
		textarea.focus();
		textarea.setSelectionRange(...result.selection);
	}

	function paste(event: ClipboardEvent) {
		const html = event.clipboardData?.getData('text/html');
		if (!html) return;
		event.preventDefault();
		textarea.setRangeText(
			pasteMarkdown(html),
			textarea.selectionStart,
			textarea.selectionEnd,
			'end'
		);
		value = textarea.value;
	}
</script>

<div class:density-member={density === 'member'} class="grid min-w-0 gap-3">
	<Field {id} {label} {error}>
		{#snippet children(control)}
			<div role="group" aria-label={m.markdown_formatting()} class="flex flex-wrap gap-2">
				{#each actions as { action, text, icon: Icon } (action)}
					<Button
						variant="secondary"
						size={density === 'staff' ? 'icon' : 'default'}
						aria-label={text()}
						title={density === 'staff' ? text() : undefined}
						disabled={preview}
						onclick={() => apply(action)}
					>
						<Icon aria-hidden="true" />
						{#if density === 'member'}{text()}{/if}
					</Button>
				{/each}
				<Button variant="tertiary" aria-pressed={preview} onclick={() => (preview = !preview)}
					>{m.markdown_preview()}</Button
				>
			</div>
			<textarea
				{...control}
				bind:this={textarea}
				hidden={preview}
				bind:value
				rows="8"
				onpaste={paste}
				class="ui-control w-full resize-y appearance-none"></textarea>
			{#if preview}
				<div class="border-control rounded-lg border p-3">
					{#if value.trim()}<MarkdownView {value} />{:else}<p class="text-muted">
							{m.markdown_empty()}
						</p>{/if}
				</div>
			{/if}
		{/snippet}
	</Field>
</div>
