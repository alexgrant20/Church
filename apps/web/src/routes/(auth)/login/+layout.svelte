<script lang="ts">
	import { setLoginChallenge } from '$lib/login-challenge';
	let { children } = $props();
	setLoginChallenge({ resend: null });
</script>

{@render children()}
