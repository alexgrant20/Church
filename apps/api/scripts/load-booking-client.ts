import type { seedBookingLoad } from './load-booking-fixture';

type Fixture = Awaited<ReturnType<typeof seedBookingLoad>>;

function requestData(fixture: Fixture, client: number, index: number) {
	const isGuest = index % 5 === 0;
	const user = isGuest ? undefined : fixture.users[index - Math.ceil(index / 5)];
	const ip = isGuest
		? '198.51.' + Math.floor(index / 250) + '.' + ((index % 250) + 1)
		: '192.0.2.' + (client + 1);
	return {
		headers: {
			'Content-Type': 'application/json',
			'X-Forwarded-For': '127.0.0.1, ' + ip,
			...(user && { Cookie: 'grii_session=' + user.token })
		},
		body: JSON.stringify({
			sessionId: fixture.sessionId,
			answers: [],
			people: [
				{
					...(user ? { personId: user.id } : { name: 'Load Guest ' + index }),
					ticketTypeId: Math.floor(index / 5) % 10 < 3 ? fixture.paid : fixture.free,
					addOns: [],
					answers: []
				}
			],
			...(!user && {
				guest: {
					name: 'Load Guest ' + index,
					email: 'load-guest-' + index + '@example.test',
					phone: '12345',
					address: index + ' Test Street',
					consent: true
				}
			})
		})
	};
}

export async function submitBooking(url: URL, fixture: Fixture, client: number, index: number) {
	const start = performance.now();
	try {
		const response = await fetch(new URL('/api/events/' + fixture.eventId + '/bookings', url), {
			method: 'POST',
			...requestData(fixture, client, index),
			signal: AbortSignal.timeout(30_000)
		});
		const body = await response.json();
		const busy = response.status === 503 && body.code === 'error_busy';
		const error =
			busy || (response.ok && body.bookingId)
				? undefined
				: response.status + ' ' + JSON.stringify(body);
		return { busy, error, duration: performance.now() - start };
	} catch (error) {
		return { busy: false, error: String(error), duration: performance.now() - start };
	}
}
