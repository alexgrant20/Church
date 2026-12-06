(() => {
	const preference = matchMedia('(prefers-color-scheme: dark)');

	function applyTheme() {
		const saved = localStorage.getItem('grii-theme');
		document.documentElement.dataset.theme =
			saved === 'light' || saved === 'dark' ? saved : preference.matches ? 'dark' : 'light';
	}

	applyTheme();
	preference.addEventListener('change', applyTheme);
})();
