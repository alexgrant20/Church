<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import BrandTile from '$lib/components/BrandTile.svelte';
	import ThemeSwitch from '$lib/components/ThemeSwitch.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import * as Select from '$lib/components/ui/select';
	import { Label } from '$lib/components/ui/label';
	import GuideControls from './GuideControls.svelte';
	import GuidePublishing from './GuidePublishing.svelte';
	import GuideSchedule from './GuideSchedule.svelte';
	import GuideShell from './GuideShell.svelte';
	import GuideOverlays from './GuideOverlays.svelte';
	import GuideData from './GuideData.svelte';
	import GuideForms from './GuideForms.svelte';
	import { previewLabels, type Preview } from './preview';
	import './styleguide.css';

	let preview = $state<Preview>('default');
	const items = Object.entries(previewLabels).map(([value, label]) => ({ value, label: label() }));
	const sections = {
		buttons: m.buttons,
		fields: m.fields,
		'date-field': m.date_field,
		select: m.select,
		'form-pieces': m.form_pieces,
		'radio-group': m.radio_group,
		dialogs: m.dialogs,
		sheet: m.sheet,
		toasts: m.toasts,
		menu: m.menu,
		tabs: m.tabs,
		table: m.table,
		states: m.states,
		pills: m.pills,
		avatar: m.avatar_example,
		'bottom-bar': m.member_navigation,
		'print-header': m.print_header_example,
		'markdown-editor': m.markdown_editor_example,
		'markdown-view': m.markdown_view_example,
		'photo-cropper': m.photo_cropper_example,
		'service-card': m.service_card_example,
		'announcement-card': m.announcement_card_example,
		'grid-cell': m.planning_grid
	};
	function reset() {
		preview = 'default';
	}
</script>

<svelte:head><title>{m.styleguide()}</title></svelte:head>

<main class="guide-frame">
	<aside class="guide-index">
		<div class="max-sm:hidden"><BrandTile height={56} /></div>
		<div class="sm:hidden"><BrandTile height={40} /></div>
		<nav aria-label={m.on_this_page()}>
			{#each Object.entries(sections) as [id, label] (id)}
				<TextLink href={'/styleguide#' + id}>{label()}</TextLink>
			{/each}
		</nav>
	</aside>
	<div class="guide-sheet">
		<PageTitle title={m.styleguide()} subtitle={m.styleguide_subtitle()}>
			{#snippet actions()}<ThemeSwitch />{/snippet}
		</PageTitle>
		<div class="guide-toolbar">
			<TextLink href="/styleguide/screens">{m.design_gallery()}</TextLink>
			<Label for="preview-state">{m.preview_state()}</Label>
			<Select.Root
				type="single"
				value={preview}
				onValueChange={(value) => {
					if (Object.hasOwn(previewLabels, value)) preview = value as Preview;
				}}
				{items}
			>
				<Select.Trigger id="preview-state" class="w-36"><Select.Value /></Select.Trigger>
				<Select.Content
					>{#each items as item (item.value)}<Select.Item {...item} />{/each}</Select.Content
				>
			</Select.Root>
		</div>
		{#key preview}
			<GuideControls {preview} {reset} />
			<GuideForms {preview} {reset} />
			<GuideOverlays {preview} {reset} />
			<GuideData {preview} {reset} />
			<GuideShell />
			<GuidePublishing />
			<GuideSchedule />
		{/key}
	</div>
</main>
