// Type-only imports are erased at build time, so no server code reaches the browser.
import type { TreeLink } from '$lib/server/modules/member/tree-arrange';
import type { TreeNode } from '$lib/server/modules/member/tree-service';

export type { TreeLink, TreeNode };

export const W = 152;
export const H = 56;
export const COL = 168;
export const ROW = 112;

type Line = { d: string; ended: boolean };

// One path per spouse pair, and one elbow per child: from the couple's midpoint when both
// parents are a couple in the tree, otherwise from each parent's bottom edge.
export function linesOf(nodes: TreeNode[], links: TreeLink[]): Line[] {
	const at = new Map(nodes.map((n) => [n.key, { x: n.column * COL, y: n.generation * ROW }]));
	const couple = (a: string, b: string) =>
		links.some(
			(l) => l.kind === 'spouse' && [l.from, l.to].includes(a) && [l.from, l.to].includes(b)
		);
	const lines: Line[] = links
		.filter((l) => l.kind === 'spouse')
		.map((l) => {
			const [a, b] = [at.get(l.from)!, at.get(l.to)!].sort((p, q) => p.x - q.x);
			return { d: `M${a.x + W} ${a.y + H / 2} L${b.x} ${b.y + H / 2}`, ended: l.ended };
		});
	const parents = new Map<string, string[]>();
	for (const l of links.filter((l) => l.kind === 'parent')) {
		parents.set(l.to, [...(parents.get(l.to) ?? []), l.from]);
	}
	for (const [child, ps] of parents) {
		const c = at.get(child)!;
		const [p, q] = ps.map((k) => at.get(k)!);
		const starts =
			ps.length === 2 && couple(ps[0], ps[1]) && p.y === q.y
				? [{ x: (p.x + q.x + W) / 2, y: p.y + H / 2 }]
				: ps.map((k) => ({ x: at.get(k)!.x + W / 2, y: at.get(k)!.y + H }));
		for (const s of starts) {
			const mid = c.y - (ROW - H) / 2;
			lines.push({ d: `M${s.x} ${s.y} V${mid} H${c.x + W / 2} V${c.y}`, ended: false });
		}
	}
	return lines;
}
