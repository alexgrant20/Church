import {
	branchParams,
	cashbookInput,
	financeCategoryInput,
	financeCategoryPatch,
	financeDayParams,
	financeMonthInput,
	financeMonthParams,
	offeringsInput
} from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { closeMonth, getFinance, reopenMonth, saveCashbook } from './book-service';
import { createCategory, editCategory, getCategories } from './category-service';
import { createEntry, editEntry, listEntries, removeEntry } from './entry-service';
import { getOfferings, setOfferings } from './offering-service';
import { getMonth } from './summary-service';

const book = '/branches/:id/finance';

export const financeRoutes = new Elysia({ name: 'finance' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get(book, ({ actor, params }) => getFinance(actor, params.id), { params: branchParams })
	.put(book, ({ actor, params, body }) => saveCashbook(actor, params.id, body), {
		params: branchParams,
		body: cashbookInput
	})
	.get(`${book}/months/:month`, ({ actor, params }) => getMonth(actor, params.id, params.month), {
		params: financeMonthParams
	})
	.post(`${book}/close`, ({ actor, params, body }) => closeMonth(actor, params.id, body.month), {
		params: branchParams,
		body: financeMonthInput
	})
	.post(`${book}/reopen`, ({ actor, params, body }) => reopenMonth(actor, params.id, body.month), {
		params: branchParams,
		body: financeMonthInput
	})
	.get(
		`${book}/offerings/:date`,
		({ actor, params }) => getOfferings(actor, params.id, params.date),
		{ params: financeDayParams }
	)
	.put(
		`${book}/offerings/:date`,
		({ actor, params, body }) => setOfferings(actor, params.id, params.date, body),
		{ params: financeDayParams, body: offeringsInput }
	)
	.get(`${book}/entries`, ({ actor, params, query }) => listEntries(actor, params.id, query), {
		params: branchParams
	})
	.post(`${book}/entries`, ({ actor, params, body }) => createEntry(actor, params.id, body), {
		params: branchParams
	})
	.put('/finance-entries/:id', ({ actor, params, body }) => editEntry(actor, params.id, body), {
		params: branchParams
	})
	.delete('/finance-entries/:id', ({ actor, params }) => removeEntry(actor, params.id), {
		params: branchParams
	})
	.get('/finance-categories', ({ actor }) => getCategories(actor))
	.post('/finance-categories', ({ actor, body }) => createCategory(actor, body), {
		body: financeCategoryInput
	})
	.patch(
		'/finance-categories/:id',
		({ actor, params, body }) => editCategory(actor, params.id, body),
		{ params: branchParams, body: financeCategoryPatch }
	);
