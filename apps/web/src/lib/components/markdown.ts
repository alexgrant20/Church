import DOMPurify from 'dompurify';
import { Marked } from 'marked';

const markdown: Marked = new Marked({
	gfm: true,
	breaks: true,
	renderer: {
		html({ text, block }): string {
			// A raw HTML block can also contain Markdown after its closing tag.
			if (block) {
				const fragment = DOMPurify.sanitize(text, { ALLOWED_TAGS: [], RETURN_DOM_FRAGMENT: true });
				const remainder = fragment?.textContent?.trim();
				if (remainder) return markdown.parse(remainder.replaceAll('<', '&lt;'), { async: false });
			}
			return '';
		},
		image() {
			return '';
		}
	}
});

export function renderMarkdown(value: string): string {
	const result = markdown.parse(value, { async: false });
	const fragment = DOMPurify.sanitize(result, {
		ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'a'],
		ALLOWED_ATTR: ['href'],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
		RETURN_DOM: true
	});
	if (!fragment) return '';
	for (const link of fragment.querySelectorAll('a')) {
		const href = link.getAttribute('href');
		if (!href || !/^(https:|mailto:)/i.test(href)) {
			link.removeAttribute('href');
			continue;
		}
		link.setAttribute('rel', 'noopener noreferrer');
		link.setAttribute('target', '_blank');
	}
	return fragment.innerHTML;
}

export type ToolbarAction = 'bold' | 'italic' | 'heading' | 'bullet' | 'ordered' | 'quote';
type Selection = [number, number];

const linePrefixes = {
	heading: () => '## ',
	bullet: () => '- ',
	ordered: (index: number) => `${index + 1}. `,
	quote: () => '> '
};

export function applyToolbar(
	text: string,
	[start, end]: Selection,
	action: ToolbarAction
): {
	text: string;
	selection: Selection;
} {
	if (action === 'bold' || action === 'italic') {
		const marker = action === 'bold' ? '**' : '*';
		return {
			text: text.slice(0, start) + marker + text.slice(start, end) + marker + text.slice(end),
			selection: [start + marker.length, end + marker.length]
		};
	}
	const lineStart = start ? text.lastIndexOf('\n', start - 1) + 1 : 0;
	const nextBreak = text.indexOf('\n', end);
	const lineEnd = nextBreak === -1 ? text.length : nextBreak;
	const lines = text.slice(lineStart, lineEnd).split('\n');
	const prefix = linePrefixes[action];
	const formatted = lines.map((line, index) => prefix(index) + line).join('\n');
	return {
		text: text.slice(0, lineStart) + formatted + text.slice(lineEnd),
		selection: [start + prefix(0).length, end + formatted.length - (lineEnd - lineStart)]
	};
}

function clipboardText(node: Node, depth = 0): string {
	if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
	if (!(node instanceof Element))
		return [...node.childNodes].map((child) => clipboardText(child, depth)).join('');
	if (node.matches('script, style, template, noscript')) return '';
	if (node.matches('br')) return '\n';
	if (node.matches('ul, ol')) {
		const lines = [...node.children]
			.filter((child) => child.matches('li'))
			.map((item, index) => {
				const marker = node.matches('ol') ? `${index + 1}. ` : '- ';
				const content = [...item.childNodes]
					.map((child) => clipboardText(child, depth + 1))
					.join('')
					.trim();
				return '    '.repeat(depth) + marker + content;
			});
		return (depth ? '\n' : '\n\n') + lines.join('\n') + (depth ? '\n' : '\n\n');
	}
	const content = [...node.childNodes].map((child) => clipboardText(child, depth)).join('');
	return node.matches('p, div, h1, h2, h3, h4, h5, h6, blockquote, section')
		? '\n\n' + content.trim() + '\n\n'
		: content;
}

export function pasteMarkdown(html: string): string {
	const template = document.createElement('template');
	template.innerHTML = html;
	return clipboardText(template.content)
		.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n')
		.trim();
}
