import { pickLocale } from '@grii/shared';
import { locales } from '$lib/paraglide/runtime.js';

const deviceKey = 'grii-locale';
const accountKey = 'grii-account-locale';

class LocaleChoice {
	private device = $state(
		localStorage.getItem(deviceKey) ?? pickLocale(navigator.languages, locales)
	);
	// Kept across reloads so a signed-in page never opens in the device's language first.
	private signedIn = $state(localStorage.getItem(accountKey));

	get chosen() {
		return this.signedIn ?? this.device;
	}

	get account() {
		return this.signedIn;
	}

	set account(value: string | null) {
		this.signedIn = value;
		if (value) localStorage.setItem(accountKey, value);
		else localStorage.removeItem(accountKey);
	}

	saveOnDevice(value: string) {
		this.device = value;
		localStorage.setItem(deviceKey, value);
	}
}

export const locale = new LocaleChoice();
