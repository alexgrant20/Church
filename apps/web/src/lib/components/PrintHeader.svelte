<script lang="ts">
	import BrandTile from './BrandTile.svelte';

	let { branchName, subtitle }: { branchName: string; subtitle: string } = $props();
</script>

<header class="print-only border-border mb-5 items-center gap-4 border-b pb-3">
	<BrandTile height={56} />
	<div>
		<p class="font-semibold">{branchName}</p>
		<p>{subtitle}</p>
	</div>
</header>

<style>
	@media print {
		header.print-only {
			display: flex;
			break-inside: avoid;
			break-after: avoid;
			print-color-adjust: exact;
		}
		p:first-child {
			font-size: 13pt;
		}
	}
</style>
