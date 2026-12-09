<script lang="ts">
	let { name, src, size }: { name: string; src?: string | null; size: 32 | 48 | 96 } = $props();
	let loaded = $state<string | null>(null);
	let failed = $state<string | null>(null);
	const initials = $derived(
		name
			.trim()
			.split(/\s+/, 2)
			.map((word) => [...word][0])
			.join('')
			.toLocaleUpperCase()
	);
</script>

<span
	aria-hidden="true"
	class="bg-raised text-text relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-medium"
	style:width={size / 16 + 'rem'}
	style:height={size / 16 + 'rem'}
>
	{#if !src || loaded !== src}{initials}{/if}
	{#if src && failed !== src}
		{#key src}
			<img
				{src}
				alt=""
				class="absolute inset-0 size-full object-cover"
				class:invisible={loaded !== src}
				onload={() => (loaded = src ?? null)}
				onerror={() => {
					failed = src ?? null;
					loaded = null;
				}}
			/>
		{/key}
	{/if}
</span>
