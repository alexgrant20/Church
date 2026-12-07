import { createContext } from 'svelte';

// The login API requires the original credentials to issue another code.
// Keep the retry callback in the login layout, so leaving the flow releases it.
export const [getLoginChallenge, setLoginChallenge] = createContext<{
	resend: (() => Promise<unknown>) | null;
}>();
