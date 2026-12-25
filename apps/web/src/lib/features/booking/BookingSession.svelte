<script lang="ts">
	import type { BookingDetail } from '@grii/shared';
	import { serviceDay } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import { formatClock } from '$lib/utils/locale';

	let { booking }: { booking: BookingDetail } = $props();
</script>

<p>{booking.sessionName}</p>
<p class="text-muted tabular-nums">
	{m.event_date_time({
		day: serviceDay(booking.sessionStartsAt, booking.timezone),
		time: formatClock(booking.sessionStartsAt, booking.timezone)
	})}
</p>
<p class="text-muted">{booking.location}</p>
