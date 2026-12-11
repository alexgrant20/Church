<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import JointBranchesField from '../schedule/JointBranchesField.svelte';
	let {
		branchId,
		value = $bindable([]),
		error
	}: { branchId: string; value?: string[]; error?: string } = $props();
</script>

<JointBranchesField {branchId} label={m.setup_shown_branches()} bind:value {error} />
