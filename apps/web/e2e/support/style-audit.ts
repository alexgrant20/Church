import type { Page } from '@playwright/test';

export const AUDIT_MATRIX = [
	{ theme: 'light', width: 375 },
	{ theme: 'dark', width: 375 },
	{ theme: 'light', width: 1280 },
	{ theme: 'dark', width: 1280 }
] as const;

function readReferenceStyles() {
	const frame = document.createElement('iframe');
	frame.hidden = true;
	document.body.append(frame);
	try {
		const reference = frame.contentDocument!;
		const rootStyle = getComputedStyle(document.documentElement);
		const scheme = reference.createElement('meta');
		scheme.name = 'color-scheme';
		scheme.content = rootStyle.colorScheme;
		reference.head.append(scheme);

		const backgrounds: Record<string, string> = {};
		for (const tag of ['button', 'input', 'select', 'textarea']) {
			const control = reference.createElement(tag);
			reference.body.append(control);
			backgrounds[tag] = frame.contentWindow!.getComputedStyle(control).backgroundColor;
		}

		// Compare computed colours in the same serialization, even when the token is hex.
		const token = rootStyle.getPropertyValue('--focus').trim();
		reference.body.style.color = token;
		const focus = token && frame.contentWindow!.getComputedStyle(reference.body).color;
		return { backgrounds, focus };
	} finally {
		frame.remove();
	}
}

function inspectElements(elements: Element[], backgrounds: Record<string, string>) {
	const problems: string[] = [];
	for (const element of elements) {
		const tag = element.localName;
		const label = element.id ? `${tag}#${element.id}` : tag;
		const report = (message: string) => problems.push(`${label}: ${message}`);
		if (element.matches('select, input:is([type=date], [type=file], [type=number])')) {
			report('forbidden native control');
		}
		if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;

		const style = getComputedStyle(element);
		if (!/^["']?IBM Plex (Sans|Mono)["']?(,|$)/.test(style.fontFamily)) {
			report(`font-family ${style.fontFamily}`);
		}
		if (Object.hasOwn(backgrounds, tag)) {
			const webkit = style.getPropertyValue('-webkit-appearance');
			if (style.appearance !== 'none' || (webkit && webkit !== 'none')) {
				report(`appearance ${style.appearance || webkit}`);
			}
			const kind = element.matches('input:is([type=submit], [type=reset], [type=button])')
				? 'button'
				: tag;
			// A house control on --surface is as white as a browser default in the light theme.
			if (style.backgroundColor === backgrounds[kind] && !element.matches('.ui-control')) {
				report(`background-color ${style.backgroundColor} matches the browser default`);
			}
		}
		if (tag === 'a' && ['rgb(0, 0, 238)', 'rgb(85, 26, 139)'].includes(style.color)) {
			report(`default link colour ${style.color}`);
		}
		if (element.matches('table, td, th') && /\b(inset|outset)\b/.test(style.borderStyle)) {
			report(`border-style ${style.borderStyle}`);
		}
	}
	return problems;
}

function inspectFocus(elements: (HTMLElement | SVGElement)[], focus: string) {
	const problems: string[] = [];
	const original = document.activeElement;
	try {
		for (const element of elements) {
			if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
			element.focus({ preventScroll: true });
			if (document.activeElement !== element) continue;

			const style = getComputedStyle(element);
			if (
				style.outlineStyle !== 'solid' ||
				style.outlineWidth !== '2px' ||
				style.outlineOffset !== '2px' ||
				style.outlineColor !== focus
			) {
				const tag = element.localName;
				const label = element.id ? `${tag}#${element.id}` : tag;
				problems.push(`${label}: focus ring ${style.outline}, offset ${style.outlineOffset}`);
			}
		}
	} finally {
		if (original instanceof HTMLElement && original !== document.body) {
			original.focus({ preventScroll: true });
		} else if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
	}
	return problems;
}

export async function auditPage(page: Page): Promise<string[]> {
	const { backgrounds, focus } = await page.evaluate(readReferenceStyles);
	const problems = await page.locator('*').evaluateAll(inspectElements, backgrounds);
	const focusable = page.locator(
		'a[href], button, input, select, textarea, [tabindex], [contenteditable], summary, iframe, audio[controls], video[controls]'
	);
	// Keyboard modality makes :focus-visible apply without tabbing out of an open overlay.
	await page.keyboard.press('Shift');
	problems.push(...(await focusable.evaluateAll(inspectFocus, focus)));

	const { width, viewport } = await page.evaluate(() => ({
		width: document.documentElement.scrollWidth,
		viewport: innerWidth
	}));
	if (width > viewport) problems.push(`page width ${width}px exceeds viewport ${viewport}px`);
	return problems;
}

/** Runs in the page: every text that does not fit its box. */
export function overflowing() {
	const found: string[] = [];
	const selector = 'p, h1, h2, h3, h4, label, a, button, td, th, li, dt, dd, legend, [role="tab"]';
	for (const element of document.querySelectorAll<HTMLElement>(selector)) {
		const style = getComputedStyle(element);
		// Truncation with an ellipsis is the intended way to fit long names.
		if (!element.clientWidth || style.textOverflow === 'ellipsis') continue;
		if (element.scrollWidth > element.clientWidth + 1)
			found.push(`${element.tagName.toLowerCase()} "${element.textContent?.trim().slice(0, 40)}"`);
	}
	const main = document.querySelector('main');
	if (
		document.documentElement.scrollWidth > innerWidth ||
		(main && main.scrollWidth > main.clientWidth)
	)
		found.push('page scrolls sideways');
	return found;
}
