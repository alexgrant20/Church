<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from './BlockError.svelte';
	import Field from './Field.svelte';
	import SearchSelect from './SearchSelect.svelte';
	import { Input } from './ui/input';
	import { countryItems, loadCities, loadProvinces } from './locations';
	import type { SelectItem } from './search-select';

	export type Address = {
		addressLine: string;
		countryCode: string;
		provinceCode?: string | null;
		cityCode?: string | null;
		provinceName?: string | null;
		cityName?: string | null;
	};
	type Errors = Partial<Record<keyof Address, string>>;

	const id = $props.id();
	let {
		value,
		errors = {},
		onchange
	}: {
		value: Address;
		errors?: Errors;
		onchange: (next: Address, cleared: (keyof Address)[]) => void;
	} = $props();
	const countries = countryItems();
	const indonesia = $derived(value.countryCode === 'ID');
	let provinces = $state<SelectItem[]>([]);
	let cities = $state<SelectItem[]>([]);
	let failed = $state(false);

	async function load() {
		failed = false;
		try {
			provinces = await loadProvinces();
			cities = value.provinceCode ? await loadCities(value.provinceCode) : [];
		} catch {
			failed = true;
		}
	}
	$effect(() => {
		if (indonesia) void (value.provinceCode, load());
	});

	function set(patch: Partial<Address>) {
		onchange({ ...value, ...patch }, Object.keys(patch) as (keyof Address)[]);
	}
	function setCountry(code: string | null) {
		if (!code || code === value.countryCode) return;
		set({
			countryCode: code,
			provinceCode: null,
			cityCode: null,
			provinceName: null,
			cityName: null
		});
	}
</script>

<div class="grid min-w-0 gap-4">
	<Field id={id + '-line'} label={m.address()} error={errors.addressLine}>
		{#snippet children(props)}
			<Input
				{...props}
				required
				autocomplete="street-address"
				value={value.addressLine}
				oninput={(event) => set({ addressLine: event.currentTarget.value })}
			/>
		{/snippet}
	</Field>
	<SearchSelect
		label={m.country()}
		items={countries}
		bind:value={() => value.countryCode, setCountry}
		error={errors.countryCode}
	/>
	{#if indonesia && failed}
		<BlockError text={m.load_locations_error()} onretry={load} />
	{:else if indonesia}
		<SearchSelect
			label={m.province()}
			items={provinces}
			bind:value={
				() => value.provinceCode ?? null,
				(code) => {
					if (code !== value.provinceCode) set({ provinceCode: code, cityCode: null });
				}
			}
			error={errors.provinceCode}
		/>
		{#key value.provinceCode}
			<SearchSelect
				label={m.city()}
				items={cities}
				disabled={!value.provinceCode}
				description={value.provinceCode ? undefined : m.choose_province_first()}
				bind:value={() => value.cityCode ?? null, (code) => set({ cityCode: code })}
				error={errors.cityCode}
			/>
		{/key}
	{:else}
		<Field id={id + '-province'} label={m.province_optional()} error={errors.provinceName}>
			{#snippet children(props)}
				<Input
					{...props}
					value={value.provinceName ?? ''}
					oninput={(event) => set({ provinceName: event.currentTarget.value || null })}
				/>
			{/snippet}
		</Field>
		<Field id={id + '-city'} label={m.city()} error={errors.cityName}>
			{#snippet children(props)}
				<Input
					{...props}
					required
					value={value.cityName ?? ''}
					oninput={(event) => set({ cityName: event.currentTarget.value || null })}
				/>
			{/snippet}
		</Field>
	{/if}
</div>
