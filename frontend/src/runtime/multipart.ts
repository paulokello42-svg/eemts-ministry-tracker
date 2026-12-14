/**
 * 6.9.6 (audit P2-8): story photos and videos go to the server as multipart/form-data, not as base64
 * inside JSON. The server's RestRoutes::unpack_multipart_payload() turns the request back into the
 * same `stories` structure, so every route keeps its JSON contract and the offline queue (which
 * stores JSON) keeps working unchanged.
 */

interface StoryFile {
	base64?: unknown;
	filename?: unknown;
	mimeType?: unknown;
	mime?: unknown;
	[key: string]: unknown;
}

function decodeBase64(b64: string): Uint8Array<ArrayBuffer> | null {
	try {
		const bin = atob(b64);
		const out = new Uint8Array(new ArrayBuffer(bin.length));
		for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
		return out;
	} catch {
		return null;
	}
}

/**
 * The FormData to send instead of `jsonBody`, or null to send the JSON as it is: no story files,
 * malformed input, or files that together exceed `maxBytes` (the server's upload limit; base64 JSON
 * is still accepted up to post_max_size).
 */
export function storyBodyToFormData(jsonBody: string, maxBytes: number): FormData | null {
	if (typeof FormData === 'undefined' || typeof Blob === 'undefined') return null;
	let body: unknown;
	try {
		body = JSON.parse(jsonBody);
	} catch {
		return null;
	}
	if (!body || typeof body !== 'object') return null;
	const stories = (body as { stories?: unknown }).stories;
	if (!Array.isArray(stories)) return null;

	const blobs: Array<[string, Blob, string]> = [];
	let total = 0;
	const outStories = stories.map((st, si) => {
		if (!st || typeof st !== 'object' || !Array.isArray((st as { files?: unknown }).files)) return st;
		const files = ((st as { files: unknown[] }).files).map((f, fi) => {
			if (!f || typeof f !== 'object') return f;
			const file = f as StoryFile;
			if (typeof file.base64 !== 'string' || file.base64 === '') return f;
			const bytes = decodeBase64(file.base64);
			if (!bytes) return f;
			const key = `story_${si}_file_${fi}`;
			const mime = typeof file.mimeType === 'string' && file.mimeType ? file.mimeType : typeof file.mime === 'string' && file.mime ? file.mime : 'application/octet-stream';
			const name = typeof file.filename === 'string' && file.filename ? file.filename : key;
			total += bytes.byteLength;
			blobs.push([key, new Blob([bytes], { type: mime }), name]);
			const { base64: _drop, ...rest } = file;
			return { ...rest, upload: key };
		});
		return { ...(st as object), files };
	});

	if (blobs.length === 0) return null;
	if (maxBytes > 0 && total > maxBytes) return null;

	const form = new FormData();
	form.append('payload', JSON.stringify({ ...(body as object), stories: outStories }));
	for (const [key, blob, name] of blobs) form.append(key, blob, name);
	return form;
}
