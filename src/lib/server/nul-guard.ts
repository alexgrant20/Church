// Postgres text cannot hold a NUL byte, so a search or id carrying one fails deep in a query as a
// 500. Refusing it at the edge turns that into one plain 400 for every route.
export const hasNul = (url: URL) =>
	url.pathname.includes('%00') || url.search.includes('%00') || url.href.includes('\u0000');
