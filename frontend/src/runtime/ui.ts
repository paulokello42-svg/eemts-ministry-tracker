/**
 * Native TypeScript runtime for window.EEMTS_UI and window.EEMTS_Auth.
 * Provides escaping, toasts, confirmDialog, nation/flag/language catalogs, client-side image compression,
 * QR SVG generator, low-data mode, haptics, layout spatial audit, and role="button" keyboard activation.
 */

export interface WorldNation {
	name: string;
	flag?: string;
	iso2?: string;
	dial?: string;
}

export interface CompressedImage {
	filename: string;
	mimeType: string;
	size: number;
	base64: string;
}

export interface ToastOptions {
	dedupeKey?: string;
	actionLabel?: string;
	busyLabel?: string;
	onAction?: () => void;
	title?: string;
	autohide?: boolean;
}

export interface UiRuntime {
	escapeHtml: (val: unknown) => string;
	haptic: (kind?: string) => void;
	renderQrCodeSvg: (text: string, pixelSize?: number) => string;
	setWorldNations: (list: WorldNation[]) => void;
	getWorldNations: () => WorldNation[];
	getFlag: (nationName: string) => string;
	renderFlagImg: (iso2: string, nationName?: string, cls?: string) => string;
	flagEmojiPrefix: (emoji?: string) => string;
	supportsFlagEmoji: () => boolean;
	runSpatialAudit: () => void;
	isLowDataMode: () => boolean;
	setLowDataMode: (enabled: boolean) => boolean;
	toggleLowDataMode: () => boolean;
	showFieldError: (inputEl: HTMLElement | null, message?: string) => void;
	clearFieldErrors: (rootEl?: Document | Element | null) => void;
	setSubmitLoading: (btnEl: HTMLButtonElement | null, isLoading: boolean, busyLabel?: string) => void;
	getNationIso2: (nationName: string) => string;
	nationWithFlag: (nationName: string) => string;
	renderNationBadge: (nationName: string, extraClass?: string) => string;
	compressImageFile: (file: File, maxDim?: number, quality?: number) => Promise<CompressedImage>;
	toast: (message: string, type?: string, durationMs?: number, opts?: ToastOptions | null) => void;
	shareContent: (opts?: { title?: string; text?: string; url?: string }) => Promise<boolean>;
	confirmDialog: (title: string, message: string, confirmLabel?: string, isDanger?: boolean) => Promise<boolean>;
	setLanguageCatalog: (catObj: Record<string, string[]>) => void;
	getLanguageCatalog: () => Record<string, string[]>;
	getLanguageOptionsHtml: (selectedVal?: string) => string;
	setLanguageSelectValue: (el: HTMLSelectElement | null, val?: string) => void;
	populateAllLanguageSelects: (root?: Document | Element | null) => void;
}

const ESC_MAP: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;',
};

const NATION_ISO_ALIASES: Record<string, string> = {
	'united states': 'us',
	'united states of america': 'us',
	'usa': 'us',
	'united kingdom': 'gb',
	'uk': 'gb',
	'czechia': 'cz',
	'czech republic': 'cz',
	'drc': 'cd',
	'drc-east': 'cd',
	'drc-west': 'cd',
	'democratic republic of the congo': 'cd',
	'congo-kinshasa': 'cd',
	'republic of the congo': 'cg',
	'congo-brazzaville': 'cg',
	"cote d'ivoire": 'ci',
	'ivory coast': 'ci',
	'eswatini': 'sz',
	'swaziland': 'sz',
	'tanzania': 'tz',
	'south korea': 'kr',
	'vietnam': 'vn',
	'russia': 'ru',
	'laos': 'la',
	'bolivia': 'bo',
	'venezuela': 've',
	'syria': 'sy',
	'iran': 'ir',
};

function initEemtsAuth(): void {
	const w = window as unknown as {
		EEMTS_Auth?: {
			absorb: (res: Record<string, unknown> | null | undefined) => void;
			getToken: () => string;
			getCsrf: () => string;
			getCacheScope: () => string;
			clear: () => void;
			headers: (method?: string) => Record<string, string>;
		};
	};
	if (w.EEMTS_Auth) return;
	try { localStorage.removeItem('eemts_session_token'); } catch { /* noop */ }
	const TAB_KEY = 'eemts_tab_session';
	const mem = { token: '', csrf: '', scope: '' };
	try { mem.token = String(sessionStorage.getItem(TAB_KEY) || ''); } catch { /* noop */ }
	w.EEMTS_Auth = {
		absorb(res) {
			if (!res || typeof res !== 'object') return;
			if (res.sessionToken) {
				mem.token = String(res.sessionToken);
				try { sessionStorage.setItem(TAB_KEY, mem.token); } catch { /* noop */ }
			}
			if (res.csrfToken) mem.csrf = String(res.csrfToken);
			if (res.cacheScope) mem.scope = String(res.cacheScope);
		},
		getToken() { return mem.token; },
		getCsrf() { return mem.csrf; },
		getCacheScope() { return mem.scope; },
		clear() {
			mem.token = ''; mem.csrf = ''; mem.scope = '';
			try { sessionStorage.removeItem(TAB_KEY); } catch { /* noop */ }
		},
		headers(method) {
			const h: Record<string, string> = {};
			if (mem.token) h['X-EEMTS-Session'] = mem.token;
			if (mem.scope) h['X-EEMTS-Cache-Scope'] = mem.scope;
			const m = String(method || 'GET').toUpperCase();
			if (mem.csrf && m !== 'GET' && m !== 'HEAD') h['X-EEMTS-CSRF'] = mem.csrf;
			return h;
		},
	};
}

export function createUiRuntime(): UiRuntime {
	let flagMap: Record<string, string> = {};
	let iso2Map: Record<string, string> = {};
	let worldNationsList: WorldNation[] = [];

	function escapeHtml(val: unknown): string {
		return String(val ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch] || ch);
	}

	function setWorldNations(list: WorldNation[]): void {
		worldNationsList = Array.isArray(list) ? list : [];
		flagMap = {};
		iso2Map = {};
		worldNationsList.forEach((item) => {
			if (item && item.name) {
				const lk = String(item.name).trim().toLowerCase();
				flagMap[lk] = item.flag || '🌐';
				if (item.iso2) {
					iso2Map[lk] = String(item.iso2).trim().toLowerCase();
				}
			}
		});
	}

	function getWorldNations(): WorldNation[] {
		return worldNationsList;
	}

	function getNationIso2(nationName: string): string {
		const key = String(nationName || '').trim().toLowerCase();
		if (!key) return '';
		if (iso2Map[key]) return iso2Map[key]!;
		if (NATION_ISO_ALIASES[key]) return NATION_ISO_ALIASES[key]!;
		return '';
	}

	function renderFlagImg(iso2: string, nationName?: string, cls = 'eemts-nation-flag-img'): string {
		const code = String(iso2 || '').trim().toLowerCase();
		if (!code) {
			return '<span class="eemts-nation-flag-globe" aria-hidden="true">🌐</span>';
		}
		const alt = escapeHtml(nationName || code.toUpperCase());
		const cEsc = escapeHtml(code);
		installFlagFallback();
		return `<img src="https://flagcdn.com/${cEsc}.svg" alt="${alt}" class="${escapeHtml(cls)}" loading="lazy" decoding="async" data-eemts-flag="${cEsc}">`;
	}

	// 6.9.6 (CSP): no inline onerror handler. One capture-phase listener walks a failed flag
	// through the same fallbacks as <FlagImg>: flagcdn SVG, flagcdn w80 PNG, flag-icons SVG, hidden.
	let flagFallbackInstalled = false;
	function installFlagFallback(): void {
		if (flagFallbackInstalled || typeof document === 'undefined') return;
		flagFallbackInstalled = true;
		document.addEventListener(
			'error',
			(ev) => {
				const img = ev.target;
				if (!(img instanceof HTMLImageElement)) return;
				const code = img.dataset.eemtsFlag;
				if (!code || !/^[a-z0-9-]+$/.test(code)) return;
				if (!img.dataset.step) {
					img.dataset.step = '1';
					img.src = `https://flagcdn.com/w80/${code}.png`;
				} else if (img.dataset.step === '1') {
					img.dataset.step = '2';
					img.src = `https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/${code}.svg`;
				} else {
					img.style.display = 'none';
				}
			},
			true,
		);
	}

	let flagEmojiOk: boolean | null = null;
	function supportsFlagEmoji(): boolean {
		if (flagEmojiOk !== null) return flagEmojiOk;
		flagEmojiOk = true;
		try {
			const c = document.createElement('canvas');
			c.width = 20;
			c.height = 20;
			const ctx = c.getContext('2d', { willReadFrequently: true });
			if (ctx) {
				ctx.textBaseline = 'top';
				ctx.font = '16px sans-serif';
				ctx.fillText('\u{1F1FA}\u{1F1F8}', 0, 0);
				const px = ctx.getImageData(0, 0, 20, 20).data;
				let coloured = false;
				for (let i = 0; i < px.length; i += 4) {
					const r = px[i] ?? 0;
					const g = px[i + 1] ?? 0;
					const b = px[i + 2] ?? 0;
					const a = px[i + 3] ?? 0;
					if (a > 0 && (Math.abs(r - g) > 24 || Math.abs(g - b) > 24)) {
						coloured = true;
						break;
					}
				}
				flagEmojiOk = coloured;
			}
		} catch { /* noop */ }
		return flagEmojiOk;
	}

	function flagEmojiPrefix(emoji?: string): string {
		const e = String(emoji || '').trim();
		return e && supportsFlagEmoji() ? e + ' ' : '';
	}

	function getFlag(nationName: string): string {
		const key = String(nationName || '').trim().toLowerCase();
		return supportsFlagEmoji() ? (flagMap[key] || '') : '';
	}

	function nationWithFlag(nationName: string): string {
		const n = String(nationName || '').trim();
		if (!n) return '';
		const fl = getFlag(n);
		return fl ? `${fl} ${n}` : n;
	}

	function renderNationBadge(nationName: string, extraClass = ''): string {
		const n = String(nationName || '').trim();
		if (!n) return '<span class="tw-text-eemts-muted-text tw-text-sm">—</span>';
		const iso2 = getNationIso2(n);
		const cls = extraClass ? `eemts-nation-badge ${escapeHtml(extraClass)}` : 'eemts-nation-badge';
		const flagHtml = renderFlagImg(iso2, n, 'eemts-nation-flag-img');
		return `<span class="${cls}">${flagHtml}<span>${escapeHtml(n)}</span></span>`;
	}

	function compressImageFile(file: File, maxDim = 1600, quality = 0.78): Promise<CompressedImage> {
		return new Promise((resolve, reject) => {
			if (!file || !String(file.type || '').startsWith('image/') || file.type === 'image/gif') {
				const reader = new FileReader();
				reader.onload = () => {
					const res = String(reader.result || '');
					resolve({
						filename: file.name,
						mimeType: file.type,
						size: file.size,
						base64: res.includes(',') ? (res.split(',')[1] || '') : res,
					});
				};
				reader.onerror = () => reject(reader.error);
				reader.readAsDataURL(file);
				return;
			}

			const reader = new FileReader();
			reader.onerror = () => reject(reader.error);
			reader.onload = (ev) => {
				const raw = String(ev.target?.result || '');
				const img = new Image();
				img.onerror = () => {
					resolve({
						filename: file.name,
						mimeType: file.type,
						size: file.size,
						base64: raw.includes(',') ? (raw.split(',')[1] || '') : raw,
					});
				};
				img.onload = () => {
					let { width, height } = img;
					if (width > maxDim || height > maxDim) {
						if (width >= height) {
							height = Math.round((height * maxDim) / width);
							width = maxDim;
						} else {
							width = Math.round((width * maxDim) / height);
							height = maxDim;
						}
					}
					const canvas = document.createElement('canvas');
					canvas.width = width;
					canvas.height = height;
					const ctx = canvas.getContext('2d');
					ctx?.drawImage(img, 0, 0, width, height);
					const dataUrl = canvas.toDataURL('image/jpeg', quality);
					const b64 = dataUrl.includes(',') ? (dataUrl.split(',')[1] || '') : dataUrl;
					const approxBytes = Math.round((b64.length * 3) / 4);
					const stem = file.name.replace(/\.[^.]+$/, '');
					resolve({
						filename: `${stem}.jpg`,
						mimeType: 'image/jpeg',
						size: approxBytes,
						base64: b64,
					});
				};
				img.src = raw;
			};
			reader.readAsDataURL(file);
		});
	}

	function haptic(kind = 'tap'): void {
		try {
			if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
			if (!navigator || typeof navigator.vibrate !== 'function') return;
			const nav = navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } };
			if (nav.userActivation && !nav.userActivation.hasBeenActive) return;
			const patterns: Record<string, number | number[]> = {
				tap: 8,
				success: [10, 28, 12],
				warning: [16, 36, 16],
				danger: [22, 42, 22],
			};
			navigator.vibrate(patterns[kind] ?? 8);
		} catch { /* noop */ }
	}

	function toast(message: string, type = 'primary', durationMs = 4500, opts: ToastOptions | null = null): void {
		// The shell lost its static host in the slimmed portal-shell.php, so create it on first use
		// (styled by #eemts-toast-container in eemts-portal.css); without it every toast was dropped.
		let container = document.getElementById('eemts-toast-container');
		if (!container) {
			if (!document.body) return;
			container = document.createElement('div');
			container.id = 'eemts-toast-container';
			container.className = 'eemts-toast-host';
			document.body.appendChild(container);
		}

		const dedupeKey = opts?.dedupeKey ? String(opts.dedupeKey) : '';
		if (dedupeKey) {
			const escCss = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(dedupeKey) : dedupeKey.replace(/"/g, '\\"');
			const existing = container.querySelector(`[data-toast-key="${escCss}"]`);
			if (existing) existing.remove();
		}

		const styles: Record<string, { tone: string }> = {
			primary: { tone: 'primary' },
			success: { tone: 'success' },
			warning: { tone: 'warning' },
			danger: { tone: 'danger' },
		};
		const st = styles[type] || styles.primary!;
		const hasAction = Boolean(opts?.actionLabel && typeof opts?.onAction === 'function');
		const titleText = opts?.title ? String(opts.title) : '';

		const el = document.createElement('div');
		el.className = `eemts-exec-toast is-${st.tone}`;
		if (dedupeKey) el.setAttribute('data-toast-key', dedupeKey);
		el.setAttribute('role', 'status');
		el.setAttribute('aria-live', 'polite');
		el.innerHTML = `
			<div class="eemts-exec-toast-content">
				${titleText ? `<span class="eemts-exec-toast-title">${escapeHtml(titleText)}:</span> ` : ''}<span class="eemts-exec-toast-msg">${escapeHtml(message)}</span>
			</div>
			<div class="tw-flex tw-items-center tw-gap-2 tw-shrink-0">
				${hasAction ? `<button type="button" class="eemts-exec-toast-btn">${escapeHtml(opts?.actionLabel)}</button>` : ''}
				<button type="button" class="eemts-exec-toast-close" aria-label="Dismiss notification">
					<svg class="eemts-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
				</button>
			</div>
		`;

		container.appendChild(el);
		requestAnimationFrame(() => el.classList.add('is-visible'));
		haptic(type === 'success' ? 'success' : (type === 'danger' ? 'danger' : 'tap'));

		let dismissed = false;
		const dismissToast = (): void => {
			if (dismissed) return;
			dismissed = true;
			el.classList.remove('is-visible');
			el.classList.add('is-leaving');
			setTimeout(() => el.remove(), 240);
		};

		el.querySelector('.eemts-exec-toast-close')?.addEventListener('click', dismissToast);
		if (hasAction) {
			const actBtn = el.querySelector<HTMLButtonElement>('.eemts-exec-toast-btn');
			actBtn?.addEventListener('click', () => {
				if (actBtn) {
					actBtn.disabled = true;
					actBtn.textContent = opts?.busyLabel ? String(opts.busyLabel) : 'Updating...';
				}
				try { opts?.onAction?.(); } catch { /* noop */ }
			});
		}

		const autoHide = !(opts && opts.autohide === false);
		let timerId: ReturnType<typeof setTimeout> | null = null;
		const startTimer = (): void => {
			if (!autoHide) return;
			timerId = setTimeout(dismissToast, Math.max(1500, Number(durationMs) || 4500));
		};
		el.addEventListener('mouseenter', () => { if (timerId) clearTimeout(timerId); });
		el.addEventListener('mouseleave', startTimer);
		startTimer();
	}

	async function shareContent({ title = 'EE Ministry Tracking System', text = '', url = window.location.href }: { title?: string; text?: string; url?: string } = {}): Promise<boolean> {
		if (navigator.share) {
			try {
				await navigator.share({ title, text, url });
				return true;
			} catch (e) {
				if ((e as { name?: string } | null)?.name === 'AbortError') return false;
			}
		}
		try {
			const clipText = [title, text, url].filter(Boolean).join(' — ');
			if (navigator.clipboard && navigator.clipboard.writeText) {
				await navigator.clipboard.writeText(clipText);
				toast('Link copied to clipboard for sharing.', 'success');
				return true;
			}
		} catch { /* noop */ }
		toast('Share link: ' + url, 'primary');
		return false;
	}

	function confirmDialog(title: string, message: string, confirmLabel = 'Confirm', isDanger = false): Promise<boolean> {
		const rc = (window as unknown as { EEMTS_ReactConfirm?: { ask?: (t: string, m: string, c: string, d: boolean) => Promise<boolean> } }).EEMTS_ReactConfirm;
		if (rc && typeof rc.ask === 'function') {
			return rc.ask(title, message, confirmLabel, isDanger);
		}
		// ConfirmModal is not mounted (it failed or has not started): ask with the browser's own dialog.
		// Never answer yes on the user's behalf, since callers use this before deleting or overwriting.
		try {
			return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
		} catch {
			return Promise.resolve(false);
		}
	}

	let languageCatalog: Record<string, string[]> = {
		'Core EE & Regional Ministry Languages': [
			'English (US)', 'English (UK)', 'French', 'African French', 'Portuguese', 'Spanish',
			'Arabic', 'Mandarin', 'Swahili', 'Kiswahili-Congo', 'Amharic', 'Oromo', 'Tigrinya',
			'Somali', 'Kirundi', 'Kinyarwanda', 'Luganda', 'Chichewa', 'Afrikaans', 'Zulu', 'Xhosa',
			'Sesotho', 'Setswana', 'Shona', 'Ndebele', 'Chitonga', 'Bemba', 'Nyanja', 'Malagasy',
			'Hausa', 'Yoruba', 'Igbo', 'Twi', 'Ewe', 'Ga', 'Moore', 'Bambara', 'Wolof', 'Lingala', 'Sango',
		],
		'World Languages (A–Z)': [
			'Albanian', 'Armenian', 'Assamese', 'Azerbaijani', 'Bengali', 'Bosnian', 'Bulgarian',
			'Burmese', 'Catalan', 'Cebuano', 'Croatian', 'Czech', 'Danish', 'Dutch', 'Estonian',
			'Fijian', 'Finnish', 'Georgian', 'German', 'Greek', 'Gujarati', 'Haitian Creole',
			'Hebrew', 'Hindi', 'Hungarian', 'Indonesian', 'Italian', 'Japanese', 'Kannada',
			'Kazakh', 'Khmer', 'Korean', 'Kyrgyz', 'Lao', 'Latvian', 'Lithuanian', 'Macedonian',
			'Malay', 'Malayalam', 'Marathi', 'Mongolian', 'Nepali', 'Norwegian', 'Oriya',
			'Persian (Farsi)', 'Polish', 'Punjabi', 'Romanian', 'Russian', 'Serbian', 'Sinhala',
			'Slovak', 'Slovenian', 'Swedish', 'Tagalog', 'Tamil', 'Telugu', 'Thai', 'Tok Pisin',
			'Turkish', 'Ukrainian', 'Urdu', 'Uzbek', 'Vietnamese',
		],
	};

	function getLanguageCatalog(): Record<string, string[]> {
		const copy: Record<string, string[]> = {};
		Object.keys(languageCatalog).forEach((grp) => {
			copy[grp] = Array.isArray(languageCatalog[grp]) ? languageCatalog[grp]!.slice() : [];
		});
		return copy;
	}

	function setLanguageCatalog(catObj: Record<string, string[]>): void {
		if (catObj && typeof catObj === 'object' && Object.keys(catObj).length > 0) {
			languageCatalog = catObj;
		}
		populateAllLanguageSelects();
	}

	function getLanguageOptionsHtml(selectedVal = 'English (US)'): string {
		const target = String(selectedVal || 'English (US)').trim();
		const seen = new Set<string>();
		let html = '';
		Object.keys(languageCatalog).forEach((grp) => {
			const items = Array.isArray(languageCatalog[grp]) ? languageCatalog[grp]! : [];
			if (!items.length) return;
			html += `<optgroup label="${escapeHtml(grp)}">`;
			items.forEach((lang) => {
				const clean = String(lang || '').trim();
				if (!clean || seen.has(clean.toLowerCase())) return;
				seen.add(clean.toLowerCase());
				const sel = clean.toLowerCase() === target.toLowerCase() ? ' selected' : '';
				html += `<option value="${escapeHtml(clean)}"${sel}>${escapeHtml(clean)}</option>`;
			});
			html += '</optgroup>';
		});
		if (target && !seen.has(target.toLowerCase())) {
			html = `<option value="${escapeHtml(target)}" selected>${escapeHtml(target)}</option>` + html;
		}
		return html;
	}

	function setLanguageSelectValue(el: HTMLSelectElement | null, val?: string): void {
		if (!el) return;
		const clean = String(val || 'English (US)').trim() || 'English (US)';
		el.innerHTML = getLanguageOptionsHtml(clean);
		el.value = clean;
		if (el.value !== clean) {
			const matchOpt = Array.from(el.options).find((o) => o.value.toLowerCase() === clean.toLowerCase());
			if (matchOpt) el.value = matchOpt.value;
		}
	}

	function populateAllLanguageSelects(root: Document | Element | null = document): void {
		(root || document).querySelectorAll<HTMLSelectElement>('select.eemts-language-select').forEach((sel) => {
			const cur = sel.value || sel.getAttribute('data-default-lang') || 'English (US)';
			setLanguageSelectValue(sel, cur);
		});
	}

	function renderQrCodeSvg(text: string, pixelSize = 176): string {
		const data = new TextEncoder().encode(String(text || ''));
		const VERSIONS = [
			null,
			{ ver: 1, size: 21, dataBytes: 16, ecBytes: 10, align: [] as number[] },
			{ ver: 2, size: 25, dataBytes: 28, ecBytes: 16, align: [6, 18] },
			{ ver: 3, size: 29, dataBytes: 44, ecBytes: 26, align: [6, 22] },
			{ ver: 4, size: 33, dataBytes: 64, ecBytes: 36, align: [6, 26] },
			{ ver: 5, size: 37, dataBytes: 86, ecBytes: 48, align: [6, 30] },
			{ ver: 6, size: 41, dataBytes: 108, ecBytes: 64, align: [6, 34] },
		];
		let spec: { ver: number; size: number; dataBytes: number; ecBytes: number; align: number[] } | null = null;
		for (let v = 1; v < VERSIONS.length; v++) {
			const cand = VERSIONS[v];
			if (cand && data.length + 2 <= cand.dataBytes) { spec = cand; break; }
		}
		if (!spec) return '';

		const EXP = new Uint8Array(512);
		const LOG = new Uint8Array(256);
		let x = 1;
		for (let i = 0; i < 255; i++) {
			EXP[i] = x;
			LOG[x] = i;
			x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
		}
		for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255] ?? 0;

		const gfMul = (a: number, b: number) => (a === 0 || b === 0) ? 0 : (EXP[(LOG[a] ?? 0) + (LOG[b] ?? 0)] ?? 0);
		const rsGenerator = (deg: number) => {
			let poly = [1];
			for (let i = 0; i < deg; i++) {
				const next = new Array<number>(poly.length + 1).fill(0);
				for (let j = 0; j < poly.length; j++) {
					next[j] = (next[j] ?? 0) ^ (poly[j] ?? 0);
					next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j] ?? 0, EXP[i] ?? 0);
				}
				poly = next;
			}
			return poly;
		};
		const rsRemainder = (msg: number[], gen: number[]) => {
			const res = new Uint8Array(gen.length - 1);
			for (let i = 0; i < msg.length; i++) {
				const factor = (msg[i] ?? 0) ^ (res[0] ?? 0);
				res.copyWithin(0, 1);
				res[res.length - 1] = 0;
				for (let j = 0; j < res.length; j++) {
					res[j] = (res[j] ?? 0) ^ gfMul(gen[j + 1] ?? 0, factor);
				}
			}
			return res;
		};

		const bits: number[] = [];
		const pushBits = (val: number, len: number) => {
			for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
		};
		pushBits(0b0100, 4);
		pushBits(data.length, 8);
		for (let i = 0; i < data.length; i++) pushBits(data[i] ?? 0, 8);
		const maxBits = spec.dataBytes * 8;
		pushBits(0, Math.min(4, maxBits - bits.length));
		while (bits.length % 8 !== 0) bits.push(0);
		const cw: number[] = [];
		for (let i = 0; i < bits.length; i += 8) {
			let b = 0;
			for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] ?? 0);
			cw.push(b);
		}
		const pads = [0xec, 0x11];
		let pIdx = 0;
		while (cw.length < spec.dataBytes) {
			cw.push(pads[pIdx % 2] ?? 0xec);
			pIdx++;
		}
		const ecc = rsRemainder(cw, rsGenerator(spec.ecBytes));
		const allBytes = cw.concat(Array.from(ecc));

		const N = spec.size;
		const mod = Array.from({ length: N }, () => new Int8Array(N));
		const isFunc = Array.from({ length: N }, () => new Uint8Array(N));
		const setFunc = (r: number, c: number, black: boolean) => {
			if (r >= 0 && r < N && c >= 0 && c < N) {
				mod[r]![c] = black ? 2 : 1;
				isFunc[r]![c] = 1;
			}
		};

		const drawFinder = (r0: number, c0: number) => {
			for (let dr = -1; dr <= 7; dr++) {
				for (let dc = -1; dc <= 7; dc++) {
					const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
					const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
					const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
					setFunc(r0 + dr, c0 + dc, inOuter && (onBorder || inInner));
				}
			}
		};
		drawFinder(0, 0);
		drawFinder(0, N - 7);
		drawFinder(N - 7, 0);

		for (let i = 8; i < N - 8; i++) {
			setFunc(6, i, i % 2 === 0);
			setFunc(i, 6, i % 2 === 0);
		}

		if (spec.align.length >= 2) {
			for (const r of spec.align) {
				for (const c of spec.align) {
					if (isFunc[r]?.[c]) continue;
					for (let dr = -2; dr <= 2; dr++) {
						for (let dc = -2; dc <= 2; dc++) {
							setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
						}
					}
				}
			}
		}

		for (let i = 0; i <= 8; i++) {
			if (!isFunc[8]?.[i]) setFunc(8, i, false);
			if (!isFunc[i]?.[8]) setFunc(i, 8, false);
		}
		for (let i = 0; i < 8; i++) {
			setFunc(8, N - 1 - i, false);
			setFunc(N - 1 - i, 8, false);
		}
		setFunc(N - 8, 8, true);

		let bitIdx = 0;
		const totalDataBits = allBytes.length * 8;
		let upward = true;
		for (let right = N - 1; right >= 1; right -= 2) {
			if (right === 6) right = 5;
			for (let vert = 0; vert < N; vert++) {
				const r = upward ? (N - 1 - vert) : vert;
				for (let dx = 0; dx < 2; dx++) {
					const c = right - dx;
					if (!isFunc[r]?.[c]) {
						let bit = 0;
						if (bitIdx < totalDataBits) {
							bit = ((allBytes[bitIdx >>> 3] ?? 0) >>> (7 - (bitIdx & 7))) & 1;
							bitIdx++;
						}
						const masked = ((r + c) % 2 === 0) ? (bit ^ 1) : bit;
						mod[r]![c] = masked ? 2 : 1;
					}
				}
			}
			upward = !upward;
		}

		const fmtBits = 0x5412;
		const fCoords1: Array<[number, number]> = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
		const fCoords2: Array<[number, number]> = [[N - 1, 8], [N - 2, 8], [N - 3, 8], [N - 4, 8], [N - 5, 8], [N - 6, 8], [N - 7, 8], [8, N - 8], [8, N - 7], [8, N - 6], [8, N - 5], [8, N - 4], [8, N - 3], [8, N - 2], [8, N - 1]];
		for (let i = 0; i < 15; i++) {
			const b = ((fmtBits >>> i) & 1) === 1;
			const c1 = fCoords1[i]!;
			const c2 = fCoords2[i]!;
			mod[c1[0]]![c1[1]] = b ? 2 : 1;
			mod[c2[0]]![c2[1]] = b ? 2 : 1;
		}

		const quiet = 3;
		const total = N + quiet * 2;
		let rects = '';
		for (let r = 0; r < N; r++) {
			for (let c = 0; c < N; c++) {
				if (mod[r]?.[c] === 2) {
					rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`;
				}
			}
		}
		return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges" role="img" aria-label="2FA QR Code"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#0f172a">${rects}</g></svg>`;
	}

	function runSpatialAudit(): void {
		try {
			const topNav = document.getElementById('eemts-top-navbar');
			if (topNav) {
				const h = Math.round(topNav.getBoundingClientRect().height);
				if (h > 40) {
					document.documentElement.style.setProperty('--eemts-topbar-h', `${h}px`);
				}
			}
			const filtBtn = document.getElementById('btn-toggle-general-filters');
			const heroActs = document.getElementById('eemts-hero-stationary-actions');
			if (filtBtn && heroActs && filtBtn.offsetParent && heroActs.offsetParent) {
				const r1 = filtBtn.getBoundingClientRect();
				const r2 = heroActs.getBoundingClientRect();
				const overlapX = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left);
				const overlapY = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
				if (overlapX > 2 && overlapY > 2) {
					const row = filtBtn.closest<HTMLElement>('.eemts-hero-action-row');
					if (row) row.style.flexWrap = 'wrap';
				}
			}
		} catch { /* noop */ }
	}

	const win = window as unknown as {
		__eemtsLayoutGuardBound?: boolean;
		__eemtsRoleButtonKeysBound?: boolean;
		__EEMTS_MOD_VERSIONS?: Record<string, string>;
		EEMTS_registerModuleVersion?: (modName: string, modVer: string) => void;
		EEMTS_Offline?: { isLowBandwidth?: () => boolean };
	};

	if (typeof window !== 'undefined' && !win.__eemtsLayoutGuardBound) {
		win.__eemtsLayoutGuardBound = true;
		window.addEventListener('resize', runSpatialAudit, { passive: true });
		window.addEventListener('orientationchange', runSpatialAudit, { passive: true });
		setTimeout(runSpatialAudit, 120);
	}

	initEemtsAuth();

	win.__EEMTS_MOD_VERSIONS = win.__EEMTS_MOD_VERSIONS || {};
	win.EEMTS_registerModuleVersion = function (modName: string, modVer: string) {
		if (win.__EEMTS_MOD_VERSIONS) win.__EEMTS_MOD_VERSIONS[modName] = modVer;
	};

	function isLowDataMode(): boolean {
		try {
			if (localStorage.getItem('eemts_data_saver') === '1') return true;
		} catch { /* noop */ }
		return Boolean(win.EEMTS_Offline?.isLowBandwidth?.() && localStorage.getItem('eemts_data_saver') !== '0');
	}

	function setLowDataMode(enabled: boolean): boolean {
		const on = Boolean(enabled);
		try { localStorage.setItem('eemts_data_saver', on ? '1' : '0'); } catch { /* noop */ }
		document.documentElement.classList.toggle('eemts-low-data-mode', on);
		const btn = document.getElementById('eemts-low-data-toggle-btn');
		if (btn) {
			btn.classList.toggle('is-active', on);
			btn.setAttribute('aria-pressed', on ? 'true' : 'false');
			btn.title = on ? 'Low-Data Mode ON (Tap to load full media)' : 'Enable Low-Data Mode (Save mobile bandwidth)';
		}
		return on;
	}

	function toggleLowDataMode(): boolean {
		const next = !isLowDataMode();
		setLowDataMode(next);
		toast(next ? 'Low-Data Mode enabled — heavy media paused until tapped.' : 'Low-Data Mode off — full media enabled.', 'primary');
		return next;
	}

	function showFieldError(inputEl: HTMLElement | null, message?: string): void {
		if (!inputEl) return;
		inputEl.classList.add('eemts-is-invalid');
		inputEl.setAttribute('aria-invalid', 'true');
		const parent = inputEl.parentElement || inputEl;
		let errEl = parent.querySelector<HTMLElement>('.eemts-inline-field-error');
		if (!errEl) {
			errEl = document.createElement('div');
			errEl.className = 'eemts-inline-field-error';
			errEl.setAttribute('role', 'alert');
			inputEl.insertAdjacentElement('afterend', errEl);
		}
		errEl.textContent = String(message || 'Please check this field.');
		errEl.style.display = 'block';
	}

	function clearFieldErrors(rootEl?: Document | Element | null): void {
		const scope = rootEl || document;
		scope.querySelectorAll('.eemts-is-invalid').forEach((el) => {
			el.classList.remove('eemts-is-invalid');
			el.removeAttribute('aria-invalid');
		});
		scope.querySelectorAll<HTMLElement>('.eemts-inline-field-error').forEach((el) => {
			el.textContent = '';
			el.style.display = 'none';
		});
	}

	function setSubmitLoading(btnEl: HTMLButtonElement | null, isLoading: boolean, busyLabel = 'Saving...'): void {
		if (!btnEl) return;
		if (isLoading) {
			if (!btnEl.dataset.origHtml) btnEl.dataset.origHtml = btnEl.innerHTML;
			btnEl.disabled = true;
			btnEl.innerHTML = `<span class="tw-inline-block tw-me-2" role="status" aria-hidden="true"></span><span>${escapeHtml(busyLabel)}</span>`;
		} else {
			btnEl.disabled = false;
			if (btnEl.dataset.origHtml) {
				btnEl.innerHTML = btnEl.dataset.origHtml;
				delete btnEl.dataset.origHtml;
			}
		}
	}

	// Keyboard access for clickable cards and rows rendered as <div role="button" tabindex="0">:
	// Enter and Space activate them like a real button. React screens handle their own keys.
	function activateRoleButtonOnKey(ev: KeyboardEvent): void {
		if (ev.defaultPrevented || ev.repeat || ev.altKey || ev.ctrlKey || ev.metaKey) return;
		if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
		const el = ev.target as HTMLElement | null;
		if (!el || el.nodeType !== 1 || el.getAttribute('role') !== 'button') return;
		if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(el.tagName) || el.isContentEditable) return;
		if (el.closest('[data-eemts-react-root]') && !el.closest('[data-eemts-legacy-island]')) return;
		if (el.getAttribute('aria-disabled') === 'true') return;
		ev.preventDefault();
		el.click();
	}

	if (!win.__eemtsRoleButtonKeysBound) {
		win.__eemtsRoleButtonKeysBound = true;
		document.addEventListener('keydown', activateRoleButtonOnKey);
	}

	return {
		escapeHtml,
		haptic,
		renderQrCodeSvg,
		setWorldNations,
		getWorldNations,
		getFlag,
		renderFlagImg,
		flagEmojiPrefix,
		supportsFlagEmoji,
		runSpatialAudit,
		isLowDataMode,
		setLowDataMode,
		toggleLowDataMode,
		showFieldError,
		clearFieldErrors,
		setSubmitLoading,
		getNationIso2,
		nationWithFlag,
		renderNationBadge,
		compressImageFile,
		toast,
		shareContent,
		confirmDialog,
		setLanguageCatalog,
		getLanguageCatalog,
		getLanguageOptionsHtml,
		setLanguageSelectValue,
		populateAllLanguageSelects,
	};
}

export function initUiRuntime(force = false): UiRuntime {
	const w = window as unknown as { EEMTS_UI?: UiRuntime };
	if (force || !w.EEMTS_UI) {
		w.EEMTS_UI = createUiRuntime();
	}
	return w.EEMTS_UI;
}
