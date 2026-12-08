import { goto } from '$app/navigation';
import { page } from '$app/state';

export const currentStep = () => Number(page.url.searchParams.get('step') ?? 1) || 1;

// The step lives in ?step= so the browser Back button walks back through the steps.
export function goToStep(step: number, replaceState = false) {
	const url = new URL(page.url);
	url.searchParams.set('step', String(step));
	// Only the query string of this page changes; resolve() cannot add one.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	return goto(url, { replaceState, keepFocus: false, noScroll: false });
}
