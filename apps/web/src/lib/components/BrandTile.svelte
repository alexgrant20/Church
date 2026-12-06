<script lang="ts">
	import { asset } from '$app/paths';
	import { m } from '$lib/paraglide/messages.js';
	let { height }: { height: 56 | 40 } = $props();
</script>

<div
	class={[
		'inline-flex items-center rounded-lg bg-[#8c0001]',
		height === 56 ? 'h-14 px-4' : 'h-10 px-2'
	]}
>
	<img
		src={asset('/brand/grii-logo-source.png')}
		alt={m.brand_name()}
		class={height === 56 ? 'h-8 w-auto' : 'h-6 w-auto'}
	/>
</div>
