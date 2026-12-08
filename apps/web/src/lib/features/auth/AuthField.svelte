<script lang="ts" module>
	export type AuthFieldKind = 'email' | 'password' | 'newPassword' | 'code';
</script>

<script lang="ts">
	import Field from '../../components/Field.svelte';
	import { Input } from '../../components/ui/input';
	import { m } from '$lib/paraglide/messages.js';

	let { kind, error, value }: { kind: AuthFieldKind; error?: string; value?: string } = $props();
	const fields = {
		email: { label: m.email, type: 'email', autocomplete: 'username' },
		password: { label: m.password, type: 'password', autocomplete: 'current-password' },
		newPassword: { label: m.new_password, type: 'password', autocomplete: 'new-password' },
		code: { label: m.email_code, type: 'text', autocomplete: 'one-time-code' }
	} as const;
	const name = $derived(kind === 'newPassword' ? 'password' : kind);
	const field = $derived(fields[kind]);
</script>

<Field
	id={name}
	label={field.label()}
	{error}
	description={kind === 'newPassword' ? m.password_rule() : undefined}
>
	{#snippet children(attrs)}
		<Input
			{...attrs}
			{name}
			{value}
			type={field.type}
			autocomplete={field.autocomplete}
			inputmode={kind === 'code' ? 'numeric' : undefined}
			maxlength={kind === 'code' ? 6 : undefined}
			required
		/>
	{/snippet}
</Field>
