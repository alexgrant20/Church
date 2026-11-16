const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
// Sixteen digits first (a NIK), then phone numbers: + or 0 followed by 8 to 15 digits.
const NIK = /\b\d{16}\b/g;
const PHONE = /(?:\+|\b0)\d{8,15}\b/g;

// Error text can quote what a user typed, so personal data is removed before it is stored.
export const redact = (text: string) =>
	text.replace(EMAIL, '[redacted]').replace(NIK, '[redacted]').replace(PHONE, '[redacted]');
