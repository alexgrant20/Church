import { config } from '../../config';
import { midtransProvider } from './midtrans/client';

export type PaymentAccount = { isProduction: boolean; serverKey: string };
export interface PaymentProvider {
	start(args: {
		paymentId: string;
		amount: number;
		expiresInMinutes: number;
		finishUrl: string;
		customer: { name: string; email: string };
	}): Promise<{ token: string; redirectUrl: string }>;
	status(orderId: string): Promise<{
		state: 'paid' | 'failed' | 'pending';
		orderId: string;
		grossAmount: string;
		currency: string | null;
		transactionId: string | null;
	}>;
}

const fake: PaymentProvider = {
	async start({ paymentId, finishUrl }) {
		return { token: 'fake-' + paymentId, redirectUrl: finishUrl };
	},
	async status(orderId) {
		return { state: 'pending', orderId, grossAmount: '', currency: 'IDR', transactionId: null };
	}
};

export function providerFor(account: PaymentAccount) {
	return config.PAYMENT_PROVIDER === 'fake' && config.NODE_ENV !== 'production'
		? fake
		: midtransProvider(account);
}
