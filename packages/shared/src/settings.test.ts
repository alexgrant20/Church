import { expect, test } from 'bun:test';
import { settingDefinitions } from './settings';

test('each setting default passes its schema', () => {
	for (const { schema, default: value } of Object.values(settingDefinitions)) {
		expect(schema.safeParse(value).success).toBe(true);
	}
	expect(settingDefinitions['checkIn.opensMinutes'].schema.safeParse(241).success).toBe(false);
});
