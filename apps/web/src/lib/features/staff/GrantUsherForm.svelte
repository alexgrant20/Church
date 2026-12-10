<script lang="ts">
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import GrantRoleForm from './GrantRoleForm.svelte';
	let {
		branchId,
		open = $bindable(false),
		ondone
	}: { branchId: string; open?: boolean; ondone: () => void } = $props();
</script>

<StaffSheet bind:open title={m.add_usher()}>
	{#if open}<GrantRoleForm
			usherBranch={branchId}
			oncancel={() => (open = false)}
			onsaved={() => {
				open = false;
				ondone();
			}}
		/>{/if}
</StaffSheet>
