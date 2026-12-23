<script lang="ts">
	import { formatMoney } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import { formatHistoryDate } from '$lib/utils/format';
	import { paymentMethods } from '../booking/payment-methods';
	import type { StaffBookingDetail } from './staff-bookings';

	let { booking }: { booking: StaffBookingDetail } = $props();
	const paidStatus = {
		paid: m.booking_paid,
		pending: m.status_pending,
		failed: m.staff_booking_payment_failed
	};
	const commonAnswers = $derived(booking.answers.filter(({ attendeeId }) => attendeeId === null));
	const byPerson = $derived(Map.groupBy(booking.answers, ({ attendeeId }) => attendeeId));
	const paymentLabel = (method: string) =>
		Object.hasOwn(paymentMethods, method)
			? paymentMethods[method as keyof typeof paymentMethods]()
			: m.staff_booking_midtrans();
	type Answer = StaffBookingDetail['answers'][number];
	const answerText = ({ kind, value }: Answer) =>
		kind !== 'yes_no' ? value : value === 'yes' ? m.booking_yes() : m.booking_no();
</script>

<section>
	<h3 class="font-semibold">{m.booking_attendees()}</h3>
	<ul class="divide-rule m-0 list-none divide-y p-0">
		{#each booking.attendees as person (person.id)}
			<li class="grid gap-1 py-2 wrap-anywhere">
				<b class="font-medium">{person.name ?? m.missing_value()}</b>
				<div class="flex justify-between gap-2">
					<span>{person.ticket}</span><span class="tabular-nums"
						>{formatMoney(person.price, booking.currency)}</span
					>
				</div>
				{#each person.addOns as addOn (addOn.addOnId)}
					<div class="flex justify-between gap-2">
						<span
							>{addOn.name}{#if addOn.choice}{' · ' + addOn.choice}{/if}</span
						>
						<span class="tabular-nums">{formatMoney(addOn.price, booking.currency)}</span>
					</div>
				{/each}
				{#each byPerson.get(person.id) ?? [] as answer (answer.questionId)}
					<p><span class="font-medium">{answer.label}</span> · {answerText(answer)}</p>
				{/each}
			</li>
		{/each}
	</ul>
</section>

{#if commonAnswers.length}
	<section>
		<h3 class="font-semibold">{m.staff_booking_answers()}</h3>
		<dl class="grid gap-1 wrap-anywhere">
			{#each commonAnswers as answer (answer.questionId)}
				<div>
					<dt class="inline font-medium">{answer.label}</dt>
					·
					<dd class="inline">{answerText(answer)}</dd>
				</div>
			{/each}
		</dl>
	</section>
{/if}
<section>
	<h3 class="font-semibold">{m.staff_booking_payments()}</h3>
	{#if !booking.payments.length}<p class="text-muted">{m.staff_booking_no_payments()}</p>{/if}
	<ul class="divide-rule m-0 list-none divide-y p-0">
		{#each booking.payments as payment (payment.id)}
			<li class="grid gap-1 py-2 wrap-anywhere">
				<div class="flex justify-between gap-2">
					<span
						>{paymentLabel(payment.method)}{#if payment.amount > 0}{' · ' +
								paidStatus[payment.status]()}{/if}</span
					>
					<span class="tabular-nums">{formatMoney(payment.amount, booking.currency)}</span>
				</div>
				{#if payment.paidAt}<p class="text-muted">
						{formatHistoryDate(new Date(payment.paidAt))}
					</p>{/if}
				{#if payment.note}<p>{payment.note}</p>{/if}
			</li>
		{/each}
	</ul>
</section>
