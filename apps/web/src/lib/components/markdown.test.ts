import { expect, test } from 'bun:test';
import { applyToolbar, pasteMarkdown, renderMarkdown } from './markdown';

test('raw HTML is discarded and Markdown formatting survives', () => {
	const rendered = renderMarkdown('<script>x</script>**a**');
	expect(rendered).toContain('<strong>a</strong>');
	expect(rendered).not.toContain('script');
	expect(renderMarkdown('<img src="x">\n\n**b**')).not.toContain('<img');
});

test('only HTTPS and email links survive and open safely', () => {
	expect(renderMarkdown('[x](javascript:alert(1))')).not.toContain('href');
	expect(renderMarkdown('[x](http://example.com) [y](/relative)')).not.toContain('href');
	expect(renderMarkdown('[x](https://example.com)')).toContain(
		'rel="noopener noreferrer" target="_blank"'
	);
	expect(renderMarkdown('[x](mailto:hello@example.com)')).toContain(
		'href="mailto:hello@example.com"'
	);
	expect(renderMarkdown('![i](https://x/y.png)')).not.toContain('<img');
});

test('toolbar formats the selection and preserves a useful selection', () => {
	expect(applyToolbar('abc', [0, 3], 'bold')).toEqual({ text: '**abc**', selection: [2, 5] });
	expect(applyToolbar('a\nb', [0, 3], 'ordered').text).toBe('1. a\n2. b');
});

test('rich paste keeps paragraph and list structure', () => {
	expect(pasteMarkdown('<ul><li>a</li></ul>')).toBe('- a');
	expect(pasteMarkdown('<p><span>A</span></p><p>B</p><ol><li>C</li><li>D</li></ol>')).toBe(
		'A\n\nB\n\n1. C\n2. D'
	);
});
