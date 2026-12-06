import { createSubscriber } from 'svelte/reactivity';

const subscribe = createSubscriber((update) => {
	const observer = new MutationObserver(update);
	observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
	return () => observer.disconnect();
});

export const theme = {
	get current(): 'light' | 'dark' {
		subscribe();
		return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
	},
	toggle() {
		const next = theme.current === 'light' ? 'dark' : 'light';
		document.documentElement.dataset.theme = next;
		localStorage.setItem('grii-theme', next);
	}
};
