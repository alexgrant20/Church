export type SelectItem = { value: string; label: string };

// A substring match also finds "Jakarta Pusat" inside "Kota Administrasi Jakarta Pusat".
export function matchItems<T extends SelectItem>(items: T[], query: string) {
	const wanted = query.trim().toLowerCase();
	return wanted ? items.filter((item) => item.label.toLowerCase().includes(wanted)) : items;
}
