import { createContext } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';

export const [getBookingFields, setBookingFields] = createContext<SvelteSet<string>>();

export function trackBookingField() {
	const fields = getBookingFields();
	return (path: string) => () => {
		fields.add(path);
		return () => {
			fields.delete(path);
		};
	};
}
