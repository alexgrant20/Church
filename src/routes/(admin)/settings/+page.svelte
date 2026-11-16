<script lang="ts">
	import { m } from '$lib/paraglide/messages';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import SettingToggle from '$lib/components/SettingToggle.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{m.settings_title()}</title></svelte:head>

<div class="mx-auto max-w-[72rem]">
	<PageTitle title={m.settings_title()} />
	<section
		class="mt-8 flex flex-col gap-4 border-t border-rule pt-8 min-[1100px]:flex-row min-[1100px]:gap-8"
	>
		<div class="min-[1100px]:w-[28.125rem] min-[1100px]:shrink-0">
			<h2 class="text-base font-medium">{m.settings_family_tree_title()}</h2>
			<p class="text-sm text-muted">{m.settings_family_tree_body()}</p>
		</div>
		<div class="rounded-2xl bg-raised p-4 min-[1100px]:w-[43.75rem]">
			<SettingToggle
				name="membership.family_tree_enabled"
				label={m.settings_family_tree_toggle()}
				checked={data.familyTreeEnabled}
				action="?/update"
			/>
		</div>
	</section>
</div>
