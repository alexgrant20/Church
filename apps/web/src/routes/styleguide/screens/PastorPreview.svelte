<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { toast } from 'svelte-sonner';
	import { m } from '$lib/paraglide/messages.js';
	import Field from '$lib/components/Field.svelte';
	import MarkdownEditor from '$lib/components/MarkdownEditor.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { serviceDay, serviceHours } from '$lib/components/service-format';
	import PreviewStaff from './PreviewStaff.svelte';
	import { assignments, church, previewUrl, sermon, timeZone } from './sample';

	let { screen }: { screen: 'my-services' | 'sermon-editor' } = $props();
	let title = $state(String(sermon.title));
	let passage = $state(String(sermon.passage));
	let body = $state(String(sermon.body));
	const id = $props.id();
	const listNames = { upcoming: m.services_upcoming, past: m.services_past };
</script>

{#if screen === 'sermon-editor'}
	<PreviewStaff {screen} title={m.sermon_editor()}>
		<div class="grid gap-5">
			<PageTitle
				title={m.sermon_editor()}
				subtitle={m.service_place_language({
					place: church,
					language: serviceDay(sermon.date, timeZone, true)
				})}
			/>
			<form
				class="grid gap-4"
				onsubmit={(event) => {
					event.preventDefault();
					toast.success(m.sermon_saved());
				}}
			>
				<Field id={id + '-title'} label={m.sermon_title()}>
					{#snippet children(control)}<Input {...control} bind:value={title} />{/snippet}
				</Field>
				<Field id={id + '-passage'} label={m.bible_passage()}>
					{#snippet children(control)}<Input {...control} bind:value={passage} />{/snippet}
				</Field>
				<MarkdownEditor bind:value={body} label={m.sermon_summary()} density="staff" />
				<Button type="submit">{m.save()}</Button>
			</form>
		</div>
	</PreviewStaff>
{:else}
	<PreviewStaff {screen} title={m.my_services()}>
		<div class="grid gap-6">
			<PageTitle title={m.my_services()} />
			{#each ['upcoming', 'past'] as const as key (key)}
				<section>
					<h2 class="border-rule border-b pb-2 text-base font-semibold">{listNames[key]()}</h2>
					<ul class="divide-rule m-0 list-none divide-y p-0">
						{#each assignments[key] as item (item.service.name)}
							<li>
								<TextLink
									href={previewUrl('sermon-editor')}
									class="preview-service-row hover:bg-raised flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-1 py-2 no-underline"
								>
									<span class="font-medium">{item.service.name}</span>
									<span class="text-muted text-xs tabular-nums">
										{m.service_date_time({
											date: serviceDay(item.service.startsAt, timeZone),
											time: serviceHours(item.service.startsAt, item.service.endsAt, timeZone)
										})}
									</span>
									<span class="text-muted text-xs">{item.branch}</span>
									<span class="flex items-center justify-end gap-2">
										{#if key === 'past' && !item.hasSummary}<StatusPill
												tone="warning"
												label={m.summary_missing()}
											/>{/if}
										<ChevronRight class="text-muted size-4 shrink-0" aria-hidden="true" />
									</span>
								</TextLink>
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	</PreviewStaff>
{/if}
