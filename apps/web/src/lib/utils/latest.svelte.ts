/**
 * The newest answer to a small question the shell keeps asking, such as a count.
 * It is kept with the `key` it was asked for, so it never stands for another person or branch.
 * A failure answers nothing: no number, no message, and nobody is sent to sign in.
 */
export class Latest<T> {
	private stored = $state<{ key: string; value: T } | null>(null);
	private revision = 0;

	/** No key means there is nothing to ask. */
	constructor(
		private key: () => string | null,
		private ask: () => Promise<T>
	) {}

	get value() {
		return this.stored?.key === this.key() ? this.stored?.value : undefined;
	}

	async refresh() {
		const key = this.key();
		if (key === null) return;
		const revision = ++this.revision;
		const stored = await this.ask().then(
			(value) => ({ key, value }),
			() => null
		);
		// Only the newest question counts; an older answer may arrive after it.
		if (revision === this.revision) this.stored = stored;
	}
}
