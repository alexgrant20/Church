import { expect, spyOn, test } from 'bun:test';
import { sendMail } from './send';

test('development mail writes the complete message as one JSON line', async () => {
	using log = spyOn(console, 'log').mockImplementation(() => {});
	const to = 'budi@mail.com';
	const subject = 'GRII sign-in code';
	const text = 'Your sign-in code is 123456.\nIt expires in 5 minutes.';
	await sendMail(to, subject, text);
	expect(log.mock.calls).toHaveLength(1);
	expect(log.mock.calls[0]).toHaveLength(1);
	const [line] = log.mock.calls[0];
	expect(line).not.toMatch(/[\r\n]/);
	expect(JSON.parse(line)).toEqual({ to, subject, text });
});
