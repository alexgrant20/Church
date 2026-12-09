import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { fieldError } from '$lib/utils/field-error';
import { toast } from '../components/ui/sonner';
import { api, ApiError, call } from './api';
import { session } from './session.svelte';

export async function signOut() {
	try {
		await call(api.auth.logout.post());
		session.clear();
		await goto(resolve('/login'));
	} catch (error) {
		if (!(error instanceof ApiError && error.status === 401))
			toast.error(fieldError(error instanceof ApiError ? error.code : 'error_unexpected'));
	}
}

export { landingPath } from './staff-access';
