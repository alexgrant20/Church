<script lang="ts">
	import { tick } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';
	import Avatar from '$lib/components/Avatar.svelte';
	import PhotoCropper from '$lib/components/PhotoCropper.svelte';
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Sheet from '$lib/components/ui/sheet';
	import { serviceDay } from '$lib/components/service-format';
	import PreviewMember from './PreviewMember.svelte';
	import {
		church,
		household,
		member,
		portrait,
		previewUrl,
		services,
		summaries,
		timeZone
	} from './sample';

	let { screen }: { screen: 'worship' | 'me' } = $props();
	let photo = $state(portrait);
	let photoOpen = $state(false);
	let change = $state<HTMLButtonElement | null>(null);

	$effect(() => {
		const url = photo;
		return () => {
			if (url !== portrait) URL.revokeObjectURL(url);
		};
	});

	async function setPhoto(blob: Blob) {
		photo = URL.createObjectURL(blob);
		photoOpen = false;
		await tick();
		change?.focus();
	}
</script>

{#if screen === 'worship'}
	<PreviewMember title={church} pathname="/worship">
		<div class="grid gap-5">
			<h1 class="text-2xl font-semibold">{m.nav_worship()}</h1>
			<section class="grid gap-3">
				<h2 class="font-semibold">{m.services_upcoming()}</h2>
				{#each services.slice(0, 3) as service (service.name)}
					<ServiceCard {service} {timeZone} density="member" />
				{/each}
			</section>
			<section class="grid gap-3">
				<h2 class="font-semibold">{m.services_past_summaries()}</h2>
				{#each summaries as summary (summary.title)}
					<article class="preview-card grid gap-1">
						<h3 class="font-semibold">{summary.title}</h3>
						<small class="text-muted"
							>{serviceDay(summary.date, timeZone)} · {summary.speaker.name}</small
						>
						<p>{summary.excerpt}</p>
						<TextLink href={previewUrl('summary')} class="preview-member-link"
							>{m.read_summary()}</TextLink
						>
					</article>
				{/each}
			</section>
		</div>
	</PreviewMember>
{:else}
	<PreviewMember title={church} pathname="/me">
		<div class="grid gap-5">
			<h1 class="text-2xl font-semibold">{m.nav_me()}</h1>
			<section class="preview-card grid gap-4">
				<h2 class="font-semibold">{m.sample_profile()}</h2>
				<div class="flex flex-wrap items-center gap-4">
					<Avatar name={member} src={photo} size={96} />
					<div>
						<p class="text-xl font-semibold">{member}</p>
						<small class="text-muted">{church}</small>
					</div>
				</div>
				<Button bind:ref={change} class="min-h-14 w-full" onclick={() => (photoOpen = true)}
					>{m.change_photo()}</Button
				>
			</section>
			<section class="grid gap-3">
				<h2 class="font-semibold">{m.my_household()}</h2>
				<ul class="preview-card divide-rule m-0 list-none divide-y py-0">
					{#each household as person (person.name)}
						<li class="flex min-h-16 items-center gap-3 py-2">
							<Avatar
								name={person.name}
								src={person.name === member ? photo : person.photo}
								size={48}
							/>
							<div>
								<p class="font-medium">{person.name}</p>
								<small class="text-muted">{person.relation}</small>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		</div>
		<Sheet.Root bind:open={photoOpen}>
			<Sheet.Content class="density-member" data-no-print>
				<Sheet.Title class="pr-12 text-xl font-semibold">{m.change_photo()}</Sheet.Title>
				<Sheet.Description class="text-muted">{m.photo_crop_hint()}</Sheet.Description>
				<PhotoCropper onDone={setPhoto} />
			</Sheet.Content>
		</Sheet.Root>
	</PreviewMember>
{/if}
