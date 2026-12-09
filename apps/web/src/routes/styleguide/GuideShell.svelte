<script lang="ts">
	import Avatar from '$lib/components/Avatar.svelte';
	import BottomBar from '$lib/components/BottomBar.svelte';
	import PrintHeader from '$lib/components/PrintHeader.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<section id="avatar" class="guide-section">
	<h2 class="font-semibold">{m.avatar_example()}</h2>
	<div class="flex flex-wrap items-center gap-4">
		{#each [32, 48, 96] as const as size (size)}
			<Avatar
				name={m.sample_budi()}
				src={size === 32 ? 'data:image/png,broken' : undefined}
				{size}
			/>
		{/each}
		<span>{m.sample_budi()}</span>
	</div>
</section>

<section id="bottom-bar" class="guide-section">
	<h2 class="font-semibold">{m.member_navigation()}</h2>
	<div class="density-member"><BottomBar signedIn={false} /></div>
</section>

<section id="print-header" class="guide-section">
	<h2 class="font-semibold" data-no-print>{m.print_header_example()}</h2>
	<p data-no-print>{m.print_header_description()}</p>
	<PrintHeader branchName={m.sample_church()} subtitle={m.weekly_bulletin()} />
</section>
