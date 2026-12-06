import { m } from '$lib/paraglide/messages.js';

export const previewLabels = {
	default: m.default_state,
	hover: m.hover_state,
	focus: m.focus_state,
	disabled: m.disabled_state,
	error: m.error_state,
	loading: m.loading,
	empty: m.empty_state
};
export type Preview = keyof typeof previewLabels;

export function previewClass(state: Preview) {
	return state === 'hover' || state === 'focus' ? `is-${state}` : undefined;
}
