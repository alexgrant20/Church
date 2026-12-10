<script lang="ts">
	import { settingKey } from '@grii/shared';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import SettingPanel from './SettingPanel.svelte';
	import { loadSettings } from './settings';

	let { branchId }: { branchId: string | null } = $props();
	let revision = $state(0);
	const data = $derived.by(() => {
		void revision;
		return loadSettings(branchId);
	});
</script>

{#await data}
	<SkeletonRows rows={4} columns={['1fr', 'minmax(0, 2fr)']} />
{:then settings}
	<div class="divide-rule divide-y">
		{#each settingKey.options as key (key)}<SettingPanel
				{key}
				{branchId}
				initial={settings[key]}
			/>{/each}
	</div>
{:catch}<BlockError text={m.settings_load_error()} onretry={() => revision++} />{/await}
