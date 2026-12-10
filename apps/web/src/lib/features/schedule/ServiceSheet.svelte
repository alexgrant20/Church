<script lang="ts">
	import { ApiError } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, type FieldErrors } from '$lib/utils/form';
	import BlockError from '$lib/components/BlockError.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { serviceClock, serviceDay, staffServiceHours } from '$lib/components/service-format';
	import { toast } from '$lib/components/ui/sonner';
	import type { Branch } from '../branches/branch';
	import JointBranchesField from './JointBranchesField.svelte';
	import SpeakerField, { type SpeakerChoice } from './SpeakerField.svelte';
	import ServiceDetails from './ServiceDetails.svelte';
	import { preCheckInClose, saveServiceDraft, serviceTimes } from './service-draft';
	import { branchDate } from './schedule';
	import ServiceTimingFields from './ServiceTimingFields.svelte';
	import ServiceSheetActions from './ServiceSheetActions.svelte';
	import type { GridService } from './schedule-api';
	import { languageOptions } from './service-options';

	let {
		open = $bindable(false),
		service,
		branch,
		saved
	}: {
		open?: boolean;
		service: GridService | null;
		branch: Branch;
		saved: () => void;
	} = $props();
	const editable = $derived(service?.editable ?? true);
	const timezone = $derived(service?.timezone ?? branch.timezone);
	const initialTimes = $derived(serviceTimes(service, timezone));

	let name = $state(''),
		date = $state(''),
		startTime = $state(''),
		endTime = $state('');
	let language = $state('id'),
		location = $state(''),
		worshipLeader = $state('');
	let staff = $state<SpeakerChoice | null>(null),
		visiting = $state(false);
	let visitorName = $state(''),
		visitorChurch = $state(''),
		jointBranchIds = $state<string[]>([]);
	let errors = $state<FieldErrors>({}),
		failure = $state(''),
		clash = $state('');
	let busy = $state(false);
	let form = $state<HTMLFormElement | null>(null);
	let preCheckIn = $state(false),
		closeDate = $state(''),
		closeTime = $state('');

	$effect.pre(() => {
		if (!open) return;
		name = service?.name ?? '';
		({ date, startTime, endTime } = initialTimes);
		preCheckIn = service?.preCheckIn ?? false;
		const close = service?.preCheckInClosesAt;
		closeDate = close ? branchDate(close, timezone) : '';
		closeTime = close ? serviceClock(close, timezone) : '';
		language = service?.language ?? 'id';
		location = service?.location ?? '';
		worshipLeader = service?.worshipLeader ?? '';
		const speaker = service?.speaker;
		staff =
			speaker?.personId && speaker.fullName
				? { value: speaker.personId, label: speaker.fullName }
				: null;
		visitorName = speaker?.visitingName ?? '';
		visitorChurch = speaker?.church ?? '';
		visiting = Boolean(speaker?.visitingName);
		jointBranchIds = [];
		errors = {};
		failure = clash = '';
	});

	async function persist() {
		if (preCheckIn && closeDate && !closeTime) {
			errors = { preCheckInClosesAt: 'error_required' };
			return;
		}
		const fields = {
			name,
			date,
			startTime,
			endTime,
			language,
			location: location.trim() || null,
			worshipLeader: worshipLeader.trim() || null,
			speakerPersonId: visiting ? null : (staff?.value ?? null),
			visitingSpeakerName: visiting ? visitorName.trim() : null,
			visitingSpeakerChurch: visiting ? visitorChurch.trim() || null : null,
			...(service
				? {
						preCheckIn,
						preCheckInClosesAt: preCheckIn
							? preCheckInClose(closeDate || date, closeTime, timezone)
							: null
					}
				: { jointBranchIds })
		};
		const invalid = await saveServiceDraft(branch.id, service, fields);
		if (invalid) {
			errors = invalid;
			return;
		}
		toast.success(m.service_saved());
		open = false;
		saved();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !editable) return;
		errors = {};
		failure = clash = '';
		busy = true;
		try {
			await persist();
		} catch (error) {
			if (error instanceof ApiError && error.clash) {
				const { branchName, serviceName, startsAt, endsAt, timezone: otherZone } = error.clash;
				clash = m.speaker_clash({
					branch: branchName,
					service: serviceName,
					time: staffServiceHours(startsAt, endsAt, otherZone, branch.timezone)
				});
			} else if (error instanceof ApiError && error.fields) errors = error.fields;
			else
				failure =
					error instanceof ApiError && error.status === 409
						? fieldError(error.code)
						: m.service_save_error();
		} finally {
			busy = false;
			if (form && Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}

	const context = $derived(
		service
			? m.service_date_time({
					date: serviceDay(service.startsAt, timezone, true),
					time: staffServiceHours(service.startsAt, service.endsAt, timezone, branch.timezone)
				})
			: undefined
	);
</script>

<StaffSheet bind:open title={service?.name ?? m.new_service()} description={context}>
	{#if !editable && service}
		<ServiceDetails {service} />
		<TextLink href={'/services/' + service.id + '/attendance'} onclick={() => (open = false)}
			>{m.attendance()}</TextLink
		>
	{:else if open}
		<form class="grid gap-4" bind:this={form} novalidate onsubmit={submit}>
			<fieldset disabled={busy} class="grid min-w-0 gap-4">
				<SpeakerField
					bind:staff
					bind:visiting
					bind:name={visitorName}
					bind:church={visitorChurch}
					{errors}
					{clash}
					onchange={() => (clash = '')}
				/>
				<TextField
					label={m.worship_leader_label()}
					bind:value={worshipLeader}
					error={errors.worshipLeader}
				/>
				<TextField label={m.service_name()} bind:value={name} error={errors.name} />
				<ServiceTimingFields
					existing={!!service}
					bind:date
					bind:startTime
					bind:endTime
					bind:preCheckIn
					bind:closeDate
					bind:closeTime
					{errors}
				/>
				<ChoiceField
					label={m.service_language()}
					bind:value={language}
					options={languageOptions()}
					error={errors.language}
				/>
				<TextField label={m.service_location()} bind:value={location} error={errors.location} />
				{#if !service}<JointBranchesField
						label={m.joint_branches()}
						branchId={branch.id}
						bind:value={jointBranchIds}
						error={errors.jointBranchIds}
					/>{/if}
			</fieldset>
			{#if failure}<BlockError text={failure} onretry={() => form?.requestSubmit()} />{/if}
			<ServiceSheetActions
				{service}
				{busy}
				onclose={() => (open = false)}
				onremoved={() => {
					open = false;
					saved();
				}}
			/>
		</form>
	{/if}
</StaffSheet>
