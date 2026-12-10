import { setSettingInput, settingKey } from '@grii/shared';
import { Elysia } from 'elysia';
import { z } from 'zod';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { getSettingsForStaff, resetSetting, setSetting } from './service';
import {
	listPaymentAccounts,
	paymentAccountInput,
	removePaymentAccount,
	setPaymentAccount
} from './payment-account-service';

const scopeQuery = z.object({ branchId: z.union([z.uuid(), z.literal('')]).optional() });
const params = z.object({ key: settingKey });
const body = setSettingInput.extend({ branchId: z.uuid().nullable() });

export const settingsRoutes = new Elysia()
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get('/settings', ({ actor, query }) => getSettingsForStaff(actor, query.branchId || null), {
		query: scopeQuery
	})
	.put(
		'/settings/:key',
		({ actor, params, body }) => setSetting(actor, params.key, body.branchId, body.value),
		{ params, body }
	)
	.delete(
		'/settings/:key',
		({ actor, params, query }) => resetSetting(actor, params.key, query.branchId || null),
		{ params, query: scopeQuery }
	)
	.get('/payment-accounts', ({ actor }) => listPaymentAccounts(actor))
	.put('/payment-accounts', ({ actor, body }) => setPaymentAccount(actor, body), {
		body: paymentAccountInput
	})
	.delete(
		'/payment-accounts',
		({ actor, query }) => removePaymentAccount(actor, query.branchId || null),
		{
			query: scopeQuery
		}
	);
