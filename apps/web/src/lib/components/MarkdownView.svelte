<script lang="ts">
	import { renderMarkdown } from './markdown';
	let { value, excerptLines }: { value: string; excerptLines?: 2 | 3 } = $props();
	const html = $derived(renderMarkdown(value));

	function excerpt() {
		const template = document.createElement('template');
		template.innerHTML = html;
		for (const lineBreak of template.content.querySelectorAll('br')) lineBreak.replaceWith(' ');
		for (const item of template.content.querySelectorAll('li')) item.append(' ');
		const nodes = [...template.content.childNodes];
		const text = nodes.filter((node) => !/^H\d$/.test(node.nodeName) && node.textContent?.trim());
		// A heading would run into the sentence after it.
		return (text.length ? text : nodes)
			.map((node) => node.textContent?.trim())
			.filter(Boolean)
			.join(' ');
	}
</script>

{#if excerptLines}
	<p class={excerptLines === 2 ? 'line-clamp-2' : 'line-clamp-3'}>{excerpt()}</p>
{:else}
	<div class="markdown min-w-0 wrap-anywhere">
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- renderMarkdown restricts both elements and link protocols. -->
		{@html html}
	</div>
{/if}

<style>
	.markdown {
		line-height: 1.5;
	}
	.markdown :global(> * + *) {
		margin-block-start: 0.75em;
	}
	.markdown :global(h2),
	.markdown :global(h3) {
		font-weight: 600;
	}
	.markdown :global(h2) {
		font-size: 1.2em;
	}
	.markdown :global(ul),
	.markdown :global(ol) {
		padding-inline-start: 1.4em;
	}
	.markdown :global(ul) {
		list-style: disc;
	}
	.markdown :global(ol) {
		list-style: decimal;
	}
	.markdown :global(blockquote) {
		padding-inline-start: 0.85em;
		border-inline-start: 1px solid var(--control);
	}
	.markdown :global(a[href]) {
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
</style>
