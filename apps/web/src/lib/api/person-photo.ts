import { api, call } from './api';

export function uploadPersonPhoto(id: string, blob: Blob) {
	return call(
		api.people({ id }).photo.put({
			photo: new File([blob], 'photo.jpg', { type: 'image/jpeg' })
		})
	);
}

export function removePersonPhoto(id: string) {
	return call(api.people({ id }).photo.delete());
}
