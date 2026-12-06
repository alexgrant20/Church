<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Alert from '$lib/components/ui/alert-dialog';
	import * as Sheet from '$lib/components/ui/sheet';
	import * as Menu from '$lib/components/ui/dropdown-menu';
	import { toast } from '$lib/components/ui/sonner';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import Field from '$lib/components/Field.svelte';
	import Specimen from './Specimen.svelte';
	import { previewClass, type Preview } from './preview';

	let { preview, reset }: { preview: Preview; reset: () => void } = $props();
	let editing = $state(false),
		removing = $state(false),
		sheetOpen = $state(false);
	let name = $state<string>(m.sample_name()),
		draft = $state(''),
		city = $state(''),
		filter = $state('');
	const disabled = $derived(preview === 'disabled');
	const sampleClass = $derived(previewClass(preview));

	function saveName(event: SubmitEvent) {
		event.preventDefault();
		name = draft.trim();
		editing = false;
		toast.success(m.saved());
	}

	function restore() {
		name = m.sample_name();
	}
</script>

<Specimen id="dialogs" title={m.dialogs()} {preview} {reset}>
	{#if name}
		<p>{name}</p>
		<div class="flex flex-wrap gap-2">
			<Dialog.Root
				bind:open={editing}
				onOpenChange={(open) => {
					if (open) draft = name;
				}}
			>
				<Dialog.Trigger
					{disabled}
					class={sampleClass}
					aria-describedby={disabled ? 'dialogs-reason' : undefined}>{m.edit_name()}</Dialog.Trigger
				>
				<Dialog.Content>
					<Dialog.Title>{m.edit_name()}</Dialog.Title>
					<form class="grid gap-4" onsubmit={saveName}>
						<Field
							label={m.full_name()}
							id="dialog-name"
							error={!draft.trim() ? 'error_name_required' : undefined}
						>
							{#snippet children(props)}<Input {...props} required bind:value={draft} />{/snippet}
						</Field>
						<div class="flex justify-end gap-2">
							<Dialog.Close>{m.cancel()}</Dialog.Close>
							<Button type="submit" disabled={!draft.trim()}>{m.save()}</Button>
						</div>
					</form>
				</Dialog.Content>
			</Dialog.Root>

			<Alert.Root bind:open={removing}>
				<Alert.Trigger
					class={sampleClass}
					{disabled}
					aria-describedby={disabled ? 'dialogs-reason' : undefined}
					>{m.remove_person()}</Alert.Trigger
				>
				<Alert.Content>
					<Alert.Title>{m.confirm_remove_person({ name })}</Alert.Title>
					<Alert.Description>{m.remove_description()}</Alert.Description>
					<Alert.Footer>
						<Alert.Cancel>{m.cancel()}</Alert.Cancel>
						<Alert.Action
							onclick={() => {
								removing = false;
								name = '';
								toast.success(m.sample_removed());
							}}>{m.remove_person()}</Alert.Action
						>
					</Alert.Footer>
				</Alert.Content>
			</Alert.Root>
		</div>
	{:else}
		<p>{m.sample_removed()}</p>
		<Button variant="secondary" onclick={restore}>{m.reset_example()}</Button>
	{/if}
</Specimen>

<Specimen id="sheet" title={m.sheet()} {preview} {reset}>
	<Sheet.Root
		bind:open={sheetOpen}
		onOpenChange={(open) => {
			if (open) filter = city;
		}}
	>
		<Sheet.Trigger
			{disabled}
			class={sampleClass}
			aria-describedby={disabled ? 'sheet-reason' : undefined}>{m.filters()}</Sheet.Trigger
		>
		<Sheet.Content>
			<Sheet.Title>{m.filters()}</Sheet.Title>
			<Field label={m.city()} id="filter-city">
				{#snippet children(props)}<Input {...props} bind:value={filter} />{/snippet}
			</Field>
			<Button
				class="justify-self-end"
				onclick={() => {
					city = filter.trim();
					sheetOpen = false;
				}}>{m.apply()}</Button
			>
		</Sheet.Content>
	</Sheet.Root>
	{#if city}<p>{city}</p>{/if}
</Specimen>

<Specimen id="toasts" title={m.toasts()} {preview} {reset} handles={['error']}>
	<div class="flex flex-wrap gap-2">
		<Button
			variant="secondary"
			{disabled}
			class={sampleClass}
			aria-describedby={disabled ? 'toasts-reason' : undefined}
			onclick={() => toast.success(m.saved())}>{m.show_success()}</Button
		>
		<Button
			variant="secondary"
			{disabled}
			class={sampleClass}
			aria-describedby={disabled ? 'toasts-reason' : undefined}
			onclick={() => toast.error(m.save_error())}>{m.show_error()}</Button
		>
	</div>
</Specimen>

<Specimen id="menu" title={m.menu()} {preview} {reset}>
	{#if name}
		<Menu.Root>
			<Menu.Trigger
				{disabled}
				class={sampleClass}
				aria-describedby={disabled ? 'menu-reason' : undefined}>{m.actions()}</Menu.Trigger
			>
			<Menu.Content>
				<Menu.Item
					onSelect={() => {
						draft = name;
						editing = true;
					}}>{m.edit_name()}</Menu.Item
				>
				<Menu.Item variant="destructive" onSelect={() => (removing = true)}
					>{m.remove_person()}</Menu.Item
				>
			</Menu.Content>
		</Menu.Root>
	{:else}
		<Button variant="secondary" onclick={restore}>{m.reset_example()}</Button>
	{/if}
</Specimen>
