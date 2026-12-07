<script lang="ts">
	import { setLoginChallenge } from '$lib/features/auth/login-challenge';
	let { children } = $props();
	setLoginChallenge({ resend: null });
</script>

{@render children()}
