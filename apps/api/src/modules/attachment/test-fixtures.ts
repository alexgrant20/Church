import { db } from '../../db/client';
import { accounts } from '../../db/schema';
import { withTestApp } from '../../db/test-setup';
import { createSession } from '../auth/session/session';

export async function sessionCookie(personId: string) {
	await db.insert(accounts).values({ personId, passwordHash: 'set' });
	return 'grii_session=' + (await db.transaction((tx) => createSession(tx, personId)));
}

export async function upload(id: string, cookie: string) {
	const form = new FormData();
	const photo = Bun.file(import.meta.dir + '/fixtures/gps-orientation.jpg');
	form.set('photo', photo, 'picture.jpg');
	return (await withTestApp()).handle(
		new Request('http://localhost/api/people/' + id + '/photo', {
			method: 'PUT',
			headers: { cookie },
			body: form
		})
	);
}
