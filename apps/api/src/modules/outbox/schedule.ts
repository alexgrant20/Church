const minute = 60_000;
const retryMinutes = [1, 5, 15, 60];
const giveUpAfter = 3 * 24 * 60 * minute;

// attempts counts failed sends so far; null means stop trying.
export function nextAttemptAt(attempts: number, createdAt: Date, now = new Date()) {
	const delay = (retryMinutes[attempts - 1] ?? 360) * minute;
	const next = new Date(now.getTime() + delay);
	return next.getTime() - createdAt.getTime() > giveUpAfter ? null : next;
}
