<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import StatusPill from '../../components/StatusPill.svelte';
	import type { DetailPerson } from './registrations';

	let { flags }: { flags: DetailPerson['flags'] } = $props();
	type Flag = DetailPerson['flags'][number];
	function pill(flag: Flag): { tone: 'warning' | 'negative'; label: string } {
		if (flag.type === 'identity_match')
			return {
				tone: 'warning',
				label: m.flag_match({ name: flag.fullName, memberId: flag.memberId })
			};
		if (flag.type === 'other_branch')
			return { tone: 'negative', label: m.flag_other_branch({ branch: flag.branchName }) };
		if (flag.type === 'email_in_use') return { tone: 'warning', label: m.flag_email_in_use() };
		if (flag.type === 'identity_mismatch')
			return { tone: 'negative', label: m.flag_identity_mismatch() };
		if (flag.type === 'head_conflict') return { tone: 'negative', label: m.flag_head_conflict() };
		if (flag.type === 'duplicate_identity')
			return { tone: 'negative', label: m.error_duplicate_in_form() };
		return { tone: 'warning', label: m.no_identity_number() };
	}
</script>

{#if flags.length}
	<ul class="m-0 flex list-none flex-wrap gap-2 p-0">
		{#each flags as flag (flag.type)}
			<li class="max-w-full"><StatusPill {...pill(flag)} /></li>
		{/each}
	</ul>
{/if}
