export function ageOn(birthDate: string, today: string) {
	const age = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
	return today.slice(5) < birthDate.slice(5) ? age - 1 : age;
}

export function todayIn(timeZone: string, now = new Date()) {
	return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

type Editor = { personId: string; birthDate: string; householdId: string };
type Target = { id: string; birthDate: string; householdId: string };

export function canEditPerson(actor: Editor, target: Target, today: string) {
	if (actor.householdId !== target.householdId) return false;
	if (actor.personId === target.id) return true;
	return ageOn(actor.birthDate, today) >= 17 && ageOn(target.birthDate, today) < 17;
}
