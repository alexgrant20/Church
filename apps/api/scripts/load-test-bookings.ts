import assert from 'node:assert/strict';
import { channel } from 'node:diagnostics_channel';
import { loadEnvFile } from 'node:process';
import { resolve } from 'node:path';
import { submitBooking } from './load-booking-client';

loadEnvFile(resolve(import.meta.dir, '../../../.env.test'));
const target = new URL(process.env.TEST_DATABASE_URL ?? '');
assert.equal(target.pathname, '/churchapp_test');
assert.equal(target.hostname, '127.0.0.1');
assert.equal(target.port, '5432');
assert.equal(target.searchParams.size, 0);
assert.equal(process.env.NODE_ENV, 'test');
process.env.TRUST_PROXY = 'true';

const { createApp } = await import('../src/app');
const { db } = await import('../src/db/client');
const { resetDb } = await import('../src/db/test-setup');
const { runHoldsAndOffers } = await import('../src/modules/event/waitlist/job');
const { positionSnapshot } = await import('../src/modules/event/waitlist/position-repository');
const { sampleBookingLoad, seedBookingLoad } = await import('./load-booking-fixture');

const requests = 2000;
const clients = 200;
const elapsed: number[] = [];
const rounds = Array.from({ length: 10 }, () => [] as number[]);
const locks: number[] = [];
const lockChannel = channel('churchapp.booking.lock');
const markLock = (message: unknown) => locks.push(Number(message));
let busy = 0;
let samples = 0;
let peak = 0;
let ticks = 0;
const failures: string[] = [];

function percentile(values: number[], fraction: number) {
	const sorted = values.toSorted((a, b) => a - b);
	return Math.round((sorted[Math.ceil(sorted.length * fraction) - 1] ?? 0) * 10) / 10;
}

async function check(eventId: string) {
	const row = await sampleBookingLoad(eventId);
	samples++;
	peak = Math.max(peak, row.live);
	assert.ok(
		row.live <= 500 &&
			row.live === row.held_count &&
			row.sessions_match &&
			row.tickets_match &&
			row.add_ons_match,
		JSON.stringify(row)
	);
}

function timer(milliseconds: number, work: () => Promise<unknown>, first = milliseconds) {
	let active: Promise<unknown> | undefined;
	const tick = () => {
		active ??= work()
			.catch((error) => failures.push(String(error)))
			.finally(() => {
				active = undefined;
			});
	};
	let repeat: ReturnType<typeof setInterval> | undefined;
	const initial = setTimeout(() => {
		tick();
		repeat = setInterval(tick, milliseconds);
	}, first);
	return async () => {
		clearTimeout(initial);
		clearInterval(repeat);
		await active;
	};
}

async function verifyPositions(eventId: string) {
	const rows = await db.$client`
		select id from bookings where event_id = ${eventId} and status = 'waitlisted' and deleted_at is null
		order by created_at, id`;
	for (let start = 0; start < rows.length; start += 20) {
		await Promise.all(
			rows.slice(start, start + 20).map(async ({ id }, index) => {
				assert.equal(
					(await positionSnapshot(id))?.position,
					start + index + 1,
					'Waitlist position for ' + id
				);
			})
		);
	}
	return rows.length;
}

type Fixture = Awaited<ReturnType<typeof seedBookingLoad>>;

async function warmConnections(url: URL, fixture: Fixture) {
	// The burst hits a running API with established HTTP and database connections.
	await Promise.all(
		fixture.users.slice(0, clients).map(async ({ token }) => {
			const response = await fetch(new URL('/api/me/bookings?limit=1', url), {
				headers: { Cookie: 'grii_session=' + token }
			});
			assert.equal(response.status, 200);
			await response.arrayBuffer();
		})
	);
}

async function sendBurst(url: URL, fixture: Fixture) {
	await Promise.all(
		Array.from({ length: clients }, async (_, client) => {
			for (let index = client; index < requests; index += clients) {
				const result = await submitBooking(url, fixture, client, index);
				if (result.busy) busy++;
				if (result.error) failures.push(result.error);
				elapsed.push(result.duration);
				rounds[Math.floor(index / clients)].push(result.duration);
			}
		})
	);
}

function reportLoad(durationMs: number, waitlisted: number) {
	const p95Ms = percentile(elapsed, 0.95);
	const report = JSON.stringify({
		requests: elapsed.length,
		clients,
		durationMs,
		p50Ms: percentile(elapsed, 0.5),
		p95Ms,
		roundP95Ms: rounds.map((round) => percentile(round, 0.95)),
		p99Ms: percentile(elapsed, 0.99),
		lockP95Ms: percentile(locks, 0.95),
		lockMaxMs: percentile(locks, 1),
		lockSamples: locks.length,
		busy,
		unexpected: failures.length,
		counterSamples: samples,
		peakHeld: peak,
		expiryTicks: ticks,
		waitlisted
	});
	console.log(report);
	assert.match(report, /"lockP95Ms":\d+(?:\.\d+)?/);
	assert.equal(elapsed.length, requests);
	assert.equal(failures.length, 0, failures.slice(0, 5).join('\n'));
	assert.ok(locks.length > 0 && ticks > 0, 'Expected lock and expiry samples');
	assert.ok(busy / requests < 0.01, 'Busy responses must be below 1%');
	assert.ok(p95Ms < 1000, 'Request p95 must be below 1,000 ms');
}

async function load() {
	await resetDb();
	const fixture = await seedBookingLoad(requests * 0.8);
	const app = createApp().listen({ hostname: '127.0.0.1', port: 0 });
	const url = app.server!.url;
	await warmConnections(url, fixture);
	await check(fixture.eventId);
	const stopSampling = timer(1000, () => check(fixture.eventId));
	const stopExpiry = timer(
		5000,
		async () => {
			await runHoldsAndOffers(new Date(Date.now() + 11 * 60_000));
			ticks++;
		},
		2500
	);
	lockChannel.subscribe(markLock);
	const start = performance.now();
	try {
		await sendBurst(url, fixture);
	} finally {
		lockChannel.unsubscribe(markLock);
		await Promise.all([stopSampling(), stopExpiry()]);
		await app.stop();
	}
	const durationMs = Math.round(performance.now() - start);
	await check(fixture.eventId);
	const waitlisted = await verifyPositions(fixture.eventId);
	reportLoad(durationMs, waitlisted);
}

try {
	await load();
} finally {
	await db.$client.end();
}
