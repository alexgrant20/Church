<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Printer from '@lucide/svelte/icons/printer';
	import Share2 from '@lucide/svelte/icons/share-2';
	import { toast } from 'svelte-sonner';
	import { m } from '$lib/paraglide/messages.js';
	import AnnouncementCard from '$lib/components/AnnouncementCard.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import MarkdownView from '$lib/components/MarkdownView.svelte';
	import PrintHeader from '$lib/components/PrintHeader.svelte';
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import { serviceDay } from '$lib/components/service-format';
	import PreviewMember from './PreviewMember.svelte';
	import {
		announcements,
		church,
		period,
		previewUrl,
		printServices,
		sermon,
		services,
		summaries,
		timeZone
	} from './sample';

	let { screen, stress }: { screen: 'bulletin' | 'summary'; stress: boolean } = $props();
	const days = $derived(
		Map.groupBy(stress ? printServices : services, (item) =>
			serviceDay(item.startsAt, timeZone, true)
		)
	);
	const date = serviceDay(sermon.date, timeZone, true);

	async function print() {
		if (page.url.searchParams.get('screen') !== screen) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- previewUrl resolves the route before adding its query and fragment.
			await goto(previewUrl(screen));
			await tick();
		}
		window.print();
	}

	async function share() {
		const url = new URL(previewUrl('bulletin'), page.url).toString();
		try {
			if (navigator.share) {
				await navigator.share({ title: m.bulletin_title(), url });
			} else {
				await navigator.clipboard.writeText(url);
				toast.success(m.sample_share_copied());
			}
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'AbortError'))
				toast.error(m.sample_share_error());
		}
	}
</script>

<PreviewMember title={church} signedIn={false} pathname="/worship">
	{#if screen === 'bulletin'}
		<PrintHeader
			branchName={church}
			subtitle={m.sample_print_subtitle({ title: m.bulletin_title(), date: period(7) })}
		/>
		<header data-no-print class="mb-6 grid gap-3">
			<h1 class="text-2xl font-semibold">{m.bulletin_title()}</h1>
			<p class="text-muted tabular-nums"><small>{period(7)}</small></p>
			<div class="flex flex-wrap gap-2">
				<Button variant="secondary" onclick={print}
					><Printer aria-hidden="true" />{m.print_page()}</Button
				>
				<Button variant="tertiary" onclick={share}
					><Share2 aria-hidden="true" />{m.share_page()}</Button
				>
			</div>
		</header>
		<div data-print-content class="preview-public-content bg-surface grid gap-6">
			<section class="print-flow grid gap-3">
				<h2 class="text-xl font-semibold">{m.bulletin_services()}</h2>
				{#each days as [day, items] (day)}
					<div class="print-flow grid gap-2">
						<h3 class="text-muted font-medium">{day}</h3>
						{#each items as service (service.name)}
							<ServiceCard {service} {timeZone} density="member" />
						{/each}
					</div>
				{/each}
			</section>
			<section class="print-flow grid gap-3">
				<h2 class="text-xl font-semibold">{m.bulletin_announcements()}</h2>
				{#each stress ? announcements : announcements.slice(0, 3) as item (item.title)}
					<AnnouncementCard {...item} density="member" />
				{/each}
			</section>
			<section data-no-print class="grid gap-3">
				<h2 class="text-xl font-semibold">{m.bulletin_recent_summaries()}</h2>
				{#each summaries as summary (summary.title)}
					<article class="preview-card">
						<h3 class="font-semibold">{summary.title}</h3>
						<p><small class="text-muted">{summary.speaker.name}</small></p>
						<TextLink href={previewUrl('summary')} class="preview-member-link"
							>{m.read_summary()}</TextLink
						>
					</article>
				{/each}
			</section>
		</div>
	{:else}
		<PrintHeader branchName={church} subtitle={date} />
		<header class="print-flow mb-5 grid gap-3">
			<h1 class="text-2xl font-semibold">{sermon.title}</h1>
			<p class="text-muted">{sermon.passage}</p>
			<div class="flex items-center gap-3">
				<Avatar name={sermon.speaker.name} size={48} />
				<div>
					<p class="font-medium">{sermon.speaker.name}</p>
					<small class="text-muted">{date}</small>
				</div>
			</div>
			<div data-no-print>
				<Button variant="secondary" onclick={print}
					><Printer aria-hidden="true" />{m.print_page()}</Button
				>
			</div>
		</header>
		<div data-print-content class="preview-public-content bg-surface">
			<MarkdownView value={sermon.body} />
		</div>
	{/if}
</PreviewMember>
