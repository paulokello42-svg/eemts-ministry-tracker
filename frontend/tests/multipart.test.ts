import { describe, expect, it } from 'vitest';
import { storyBodyToFormData } from '../src/runtime/multipart';

/** 6.9.6 (audit P2-8): story media leaves the browser as multipart parts, not base64 JSON. */
describe('storyBodyToFormData', () => {
	const b64 = (s: string) => btoa(s);

	it('moves each base64 file into its own part and keeps the rest of the JSON', async () => {
		const body = JSON.stringify({
			code: 'WS-1',
			stories: [{ caption: 'Hi', files: [{ filename: 'a.jpg', mimeType: 'image/jpeg', size: 3, base64: b64('abc'), is_cover: true }] }],
		});
		const form = storyBodyToFormData(body, 1000)!;
		expect(form).not.toBeNull();
		const payload = JSON.parse(String(form.get('payload')));
		expect(payload.code).toBe('WS-1');
		expect(payload.stories[0].files[0]).toEqual({ filename: 'a.jpg', mimeType: 'image/jpeg', size: 3, is_cover: true, upload: 'story_0_file_0' });
		expect(JSON.stringify(payload)).not.toContain('base64');
		const part = form.get('story_0_file_0') as File;
		expect(part.size).toBe(3);
		expect(part.type).toBe('image/jpeg');
		expect(part.name).toBe('a.jpg');
		expect(await part.text()).toBe('abc');
	});

	it('keeps JSON when there is nothing to upload, the input is not JSON, or files exceed the server limit', () => {
		expect(storyBodyToFormData(JSON.stringify({ stories: [{ caption: 'x', files: [] }] }), 1000)).toBeNull();
		expect(storyBodyToFormData('not json', 1000)).toBeNull();
		expect(storyBodyToFormData(JSON.stringify({ name: 'no stories' }), 1000)).toBeNull();
		const big = JSON.stringify({ stories: [{ files: [{ base64: b64('0123456789') }] }] });
		expect(storyBodyToFormData(big, 5)).toBeNull();
		expect(storyBodyToFormData(big, 0)).not.toBeNull();
	});
});
