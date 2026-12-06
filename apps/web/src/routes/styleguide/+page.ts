import { error } from '@sveltejs/kit';

export const load = () => {
	if (!import.meta.env.DEV) error(404);
};
