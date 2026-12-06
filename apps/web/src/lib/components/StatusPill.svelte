<script lang="ts">
	let { tone, label }: { tone: 'positive' | 'negative' | 'warning' | 'neutral'; label: string } =
		$props();
</script>

<span
	class="inline-flex min-h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap"
	style:background-color={`var(--pill-${tone}-bg)`}
	style:color={`var(--pill-${tone}-ink)`}>{label}</span
>
