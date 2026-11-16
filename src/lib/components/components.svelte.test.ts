import { describe, it, expect } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import '../../routes/layout.css';
import BrandMark from './BrandMark.svelte';
import FamilyTree from './FamilyTree.svelte';
import StatusPill from './StatusPill.svelte';
import ThemeSwitch from './ThemeSwitch.svelte';
import { Button } from './ui/button';

const textSnippet = (text: string) =>
	createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));

describe('GRII components', () => {
	it('BrandMark has alt text GRII', async () => {
		const screen = render(BrandMark, { height: 24 });
		await expect.element(screen.getByAltText('GRII')).toBeVisible();
	});
	it('StatusPill keeps its label on one line', async () => {
		const screen = render(StatusPill, { tone: 'positive', label: 'Active' });
		const pill = screen.getByText('Active');
		expect(getComputedStyle(pill.element()).whiteSpace).toBe('nowrap');
	});
	it('ThemeSwitch is one Dark toggle that flips the page theme', async () => {
		const screen = render(ThemeSwitch, { current: 'light' });
		const toggle = screen.getByRole('button', { name: 'Dark' });
		await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
		await toggle.click();
		await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
		expect(document.documentElement.dataset.theme).toBe('dark');
	});
	it('a focused button shows a 2px focus ring', async () => {
		const screen = render(Button, { children: textSnippet('Save') });
		const button = screen.getByRole('button');
		// userEvent.tab() cannot focus here: the headless test frame has no document focus.
		await userEvent.keyboard('{Tab}');
		button.element().focus();
		expect(getComputedStyle(button.element()).outlineWidth).toBe('2px');
	});
});

const node = (key: string, generation: number, column: number, extra = {}) => ({
	key,
	personId: key,
	fullName: key,
	memberCode: `M-${key}`,
	isMember: true,
	deceased: false,
	root: false,
	generation,
	column,
	...extra
});

describe('FamilyTree', () => {
	const nodes = [
		node('Kid', 2, 0, { root: true }),
		node('Mom', 1, 1),
		node('Grandpa', 0, 0, { deceased: true }),
		node('Dad', 1, 0),
		node('Aunt', 1, 2, { isMember: false, memberCode: null }),
		{ ...node('hidden-1', 0, 1), personId: null, fullName: null, memberCode: null }
	];
	const links = [
		{ kind: 'spouse' as const, from: 'Dad', to: 'Mom', ended: false },
		{ kind: 'parent' as const, from: 'Dad', to: 'Kid', ended: false },
		{ kind: 'parent' as const, from: 'Grandpa', to: 'Dad', ended: false }
	];
	const draw = () => render(FamilyTree, { nodes, links, label: 'Family of Kid' });

	it('renders the root as current', async () => {
		const screen = draw();
		await expect
			.element(screen.getByRole('link', { name: /Kid/ }))
			.toHaveAttribute('aria-current', 'true');
	});
	it('renders a hidden relative without a link', async () => {
		const screen = draw();
		const hidden = screen.getByText('Relative in another branch');
		await expect.element(hidden).toBeVisible();
		expect(hidden.element().closest('a')).toBeNull();
	});
	it('orders nodes row by row', async () => {
		const screen = draw();
		const names = screen
			.getByRole('link')
			.elements()
			.map((a) => a.textContent?.trim().split(/\s/)[0]);
		expect(names).toEqual(['Grandpa', 'Dad', 'Mom', 'Aunt', 'Kid']);
	});
	it('marks deceased and non-members', async () => {
		const screen = draw();
		await expect.element(screen.getByText('Deceased')).toBeVisible();
		await expect.element(screen.getByText('Not a member')).toBeVisible();
	});
});
