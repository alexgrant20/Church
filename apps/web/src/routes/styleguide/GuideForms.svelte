<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import IdentityFields from '$lib/components/IdentityFields.svelte';
	import SearchSelect from '$lib/components/SearchSelect.svelte';
	import Specimen from './Specimen.svelte';
	import type { Preview } from './preview';

	let { preview, reset }: { preview: Preview; reset: () => void } = $props();
	const cities = [
		{ value: '31.71', label: 'Kota Administrasi Jakarta Pusat' },
		{ value: '32.01', label: 'Kabupaten Bogor' },
		{ value: '32.71', label: 'Kota Bogor' }
	];
	const densities = [
		{ name: m.staff_density, class: '' },
		{ name: m.member_density, class: 'density-member' }
	];
	let city = $state<string | null>(null);
	let type = $state<'nik' | 'passport' | null>('nik');
	let number = $state('');
</script>

<Specimen id="form-pieces" title={m.form_pieces()} {preview} {reset}>
	<div class="grid w-full gap-6 sm:grid-cols-2">
		{#each densities as density (density.class)}
			<div class="grid min-w-0 content-start gap-4 {density.class}">
				<h3 class="font-medium">{density.name()}</h3>
				<SearchSelect label={m.city()} items={cities} bind:value={city} />
				<IdentityFields bind:type bind:number />
			</div>
		{/each}
	</div>
</Specimen>
