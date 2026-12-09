<script lang="ts">
	import MarkdownEditor from '$lib/components/MarkdownEditor.svelte';
	import MarkdownView from '$lib/components/MarkdownView.svelte';
	import PhotoCropper from '$lib/components/PhotoCropper.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let value = $state(m.sample_markdown().toString());
	let photo = $state<{ type: string; width: number; height: number; bytes: number }>();
	const format = new Intl.NumberFormat('en');

	async function receive(blob: Blob) {
		const bitmap = await createImageBitmap(blob);
		photo = { type: blob.type, width: bitmap.width, height: bitmap.height, bytes: blob.size };
		bitmap.close();
	}
</script>

<section id="markdown-editor" class="guide-section">
	<h2 class="font-semibold">{m.markdown_editor_example()}</h2>
	<MarkdownEditor bind:value label={m.sermon_summary()} density="member" />
</section>

<section id="markdown-view" class="guide-section">
	<h2 class="font-semibold">{m.markdown_view_example()}</h2>
	<MarkdownView value={m.sample_markdown()} />
</section>

<section id="photo-cropper" class="guide-section">
	<h2 class="font-semibold">{m.photo_cropper_example()}</h2>
	<div class="grid gap-3">
		<PhotoCropper onDone={receive} />
		{#if photo}
			<p role="status" data-photo-bytes={photo.bytes}>
				{m.photo_exported({
					type: photo.type === 'image/jpeg' ? m.photo_format_jpeg() : photo.type,
					width: format.format(photo.width),
					height: format.format(photo.height)
				})}
			</p>
		{/if}
	</div>
</section>
