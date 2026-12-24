import { untrack } from 'svelte';
import { page } from '$app/state';

/**
 * Runs `load` when the component appears, on every change of page or of `key`, and on returning to
 * the app.
 * Nothing runs in the background.
 */
export function keepFresh(load: () => void, key?: () => unknown) {
	$effect(() => {
		void page.url.pathname;
		void key?.();
		untrack(load);
	});
	$effect(() => {
		const onReturn = () => {
			if (document.visibilityState === 'visible') load();
		};
		document.addEventListener('visibilitychange', onReturn);
		return () => document.removeEventListener('visibilitychange', onReturn);
	});
}
