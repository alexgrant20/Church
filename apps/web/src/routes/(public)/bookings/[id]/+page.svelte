<script lang="ts">
	import { page } from '$app/state';
	import { session } from '$lib/api/session.svelte';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import BookingStatus from '$lib/features/booking/BookingStatus.svelte';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head>
	<title>{session.actor ? m.my_bookings() : m.booking_title()}</title>
	<meta name="referrer" content="no-referrer" />
</svelte:head>
<PublicSession>
	{#snippet children(actor)}
		<MemberShell title={m.nav_events()} signedIn={!!actor}>
			{#key page.params.id}
				<BookingStatus
					id={page.params.id!}
					signedIn={!!actor}
					returning={page.url.searchParams.get('return') === '1'}
				/>
			{/key}
		</MemberShell>
	{/snippet}
</PublicSession>
