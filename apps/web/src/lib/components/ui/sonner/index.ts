import { toast as sonner } from 'svelte-sonner';

export { default as Toaster } from './sonner.svelte';

export const toast = {
	success(message: string) {
		return sonner.success(message);
	},
	error(message: string) {
		return sonner.error(message, { duration: Infinity });
	}
};
