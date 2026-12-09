export const photoErrors = [
	'error_photo_too_large',
	'error_photo_type',
	'error_photo_unreadable'
] as const;

export type PhotoError = (typeof photoErrors)[number];
