import type { Locator, Page } from '@playwright/test';

// Each run starts from a random block so NIKs stay unique across specs that share one database.
let next = Math.floor(Math.random() * 1e9) * 1000;
export function nik() {
	next += 1;
	return '3174' + String(next).padStart(12, '0');
}

export const jakarta = { provinceCode: '31', cityCode: '31.71' };

export async function pick(page: Page, scope: Locator, label: string, text: string, option = text) {
	const box = scope.getByRole('combobox', { name: label, exact: true });
	await box.fill(text);
	await page.getByRole('option', { name: option, exact: true }).click();
}

export async function fillJakarta(page: Page, block: Locator, nikNumber = nik()) {
	await block.getByLabel('Address', { exact: true }).fill('1 Test Street');
	await pick(page, block, 'Province', 'jakarta', 'Daerah Khusus Ibukota Jakarta');
	await pick(page, block, 'City', 'jakarta pusat', 'Kota Administrasi Jakarta Pusat');
	await block.getByRole('radio', { name: 'NIK', exact: true }).check();
	await block.getByLabel('Identity number', { exact: true }).fill(nikNumber);
}
