window.EEMTS_UI = (() => {
	const ESC_MAP = {
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#39;',
	};

	let flagMap = {};
	let iso2Map = {};
	let worldNationsList = [];

	const NATION_ISO_ALIASES = {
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
		'cote d\'ivoire': 'ci',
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

	function escapeHtml(val) {
		return String(val ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch] || ch);
	}

	function setWorldNations(list) {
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

	function getWorldNations() {
		return worldNationsList;
	}

	function getNationIso2(nationName) {
		const key = String(nationName || '').trim().toLowerCase();
		if (!key) return '';
		if (iso2Map[key]) return iso2Map[key];
		if (NATION_ISO_ALIASES[key]) return NATION_ISO_ALIASES[key];
		return '';
	}

	function renderFlagImg(iso2, nationName, cls = 'eemts-nation-flag-img') {
		const code = String(iso2 || '').trim().toLowerCase();
		if (!code) {
			return '<span class="eemts-nation-flag-globe" aria-hidden="true">🌐</span>';
		}
		const alt = escapeHtml(nationName || code.toUpperCase());
		const cEsc = escapeHtml(code);
		return `<img src="https://flagcdn.com/${cEsc}.svg" alt="${alt}" class="${escapeHtml(cls)}" loading="eager" decoding="async" onerror="if(!this.dataset.step){this.dataset.step='1';this.src='https://flagcdn.com/w80/${cEsc}.png';}else if(this.dataset.step==='1'){this.dataset.step='2';this.src='https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/${cEsc}.svg';}else{this.style.display='none';}">`;
	}

	/* Windows (and some Linux builds) cannot draw flag emoji and show the two regional letters
	   instead (e.g. "KE"). Detect once by drawing a flag on a canvas and checking for colour. */
	let flagEmojiOk = null;
	function supportsFlagEmoji() {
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
					if (px[i + 3] > 0 && (Math.abs(px[i] - px[i + 1]) > 24 || Math.abs(px[i + 1] - px[i + 2]) > 24)) {
						coloured = true;
						break;
					}
				}
				flagEmojiOk = coloured;
			}
		} catch (e) {}
		return flagEmojiOk;
	}

	/* Prefix for plain-text places (dropdown options) where an <img> flag cannot be used. */
	function flagEmojiPrefix(emoji) {
		const e = String(emoji || '').trim();
		return e && supportsFlagEmoji() ? e + ' ' : '';
	}

	function getFlag(nationName) {
		const key = String(nationName || '').trim().toLowerCase();
		return supportsFlagEmoji() ? (flagMap[key] || '') : '';
	}

	function nationWithFlag(nationName) {
		const n = String(nationName || '').trim();
		if (!n) return '';
		const fl = getFlag(n);
		return fl ? `${fl} ${n}` : n;
	}

	function renderNationBadge(nationName, extraClass = '') {
		const n = String(nationName || '').trim();
		if (!n) return '<span class="text-muted small">—</span>';
		const iso2 = getNationIso2(n);
		const cls = extraClass ? `eemts-nation-badge ${escapeHtml(extraClass)}` : 'eemts-nation-badge';
		const flagHtml = renderFlagImg(iso2, n, 'eemts-nation-flag-img');
		return `<span class="${cls}">${flagHtml}<span>${escapeHtml(n)}</span></span>`;
	}

	/**
	 * Low-bandwidth client-side image compression via HTML5 Canvas.
	 * Shrinks heavy smartphone photos (e.g. 6MB -> ~250KB) before base64 upload.
	 */
	function compressImageFile(file, maxDim = 1600, quality = 0.78) {
		return new Promise((resolve, reject) => {
			if (!file || !String(file.type || '').startsWith('image/') || file.type === 'image/gif') {
				const reader = new FileReader();
				reader.onload = () => {
					const res = String(reader.result || '');
					resolve({
						filename: file.name,
						mimeType: file.type,
						size: file.size,
						base64: res.includes(',') ? res.split(',')[1] : res,
					});
				};
				reader.onerror = reject;
				reader.readAsDataURL(file);
				return;
			}

			const reader = new FileReader();
			reader.onerror = reject;
			reader.onload = (ev) => {
				const img = new Image();
				img.onerror = () => {
					const raw = String(ev.target.result || '');
					resolve({
						filename: file.name,
						mimeType: file.type,
						size: file.size,
						base64: raw.includes(',') ? raw.split(',')[1] : raw,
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
					ctx.drawImage(img, 0, 0, width, height);
					const dataUrl = canvas.toDataURL('image/jpeg', quality);
					const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
					const approxBytes = Math.round((b64.length * 3) / 4);
					const stem = file.name.replace(/\.[^.]+$/, '');
					resolve({
						filename: `${stem}.jpg`,
						mimeType: 'image/jpeg',
						size: approxBytes,
						base64: b64,
					});
				};
				img.src = ev.target.result;
			};
			reader.readAsDataURL(file);
		});
	}

	function toast(message, type = 'primary', durationMs = 4500, opts = null) {
		const container = document.getElementById('eemts-toast-container');
		if (!container) return;

		const dedupeKey = (opts && opts.dedupeKey) ? String(opts.dedupeKey) : '';
		if (dedupeKey) {
			const existing = container.querySelector(`[data-toast-key="${CSS.escape(dedupeKey)}"]`);
			if (existing) existing.remove();
		}

		const styles = {
			primary: { icon: 'sparkles', tone: 'primary' },
			success: { icon: 'check-circle-2', tone: 'success' },
			warning: { icon: 'alert-triangle', tone: 'warning' },
			danger:  { icon: 'alert-circle', tone: 'danger' },
		};
		const st = styles[type] || styles.primary;
		const hasAction = opts && opts.actionLabel && typeof opts.onAction === 'function';
		const titleText = (opts && opts.title) ? String(opts.title) : '';

		const el = document.createElement('div');
		el.className = `eemts-exec-toast is-${st.tone}`;
		if (dedupeKey) el.setAttribute('data-toast-key', dedupeKey);
		el.setAttribute('role', 'status');
		el.setAttribute('aria-live', 'polite');
		el.innerHTML = `
			<div class="eemts-exec-toast-content">
				${titleText ? `<span class="eemts-exec-toast-title">${escapeHtml(titleText)}:</span> ` : ''}<span class="eemts-exec-toast-msg">${escapeHtml(message)}</span>
			</div>
			<div class="d-flex align-items-center gap-2 flex-shrink-0">
				${hasAction ? `<button type="button" class="eemts-exec-toast-btn">${escapeHtml(opts.actionLabel)}</button>` : ''}
				<button type="button" class="eemts-exec-toast-close" aria-label="Dismiss notification">
					<svg class="eemts-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
				</button>
			</div>
		`;

		container.appendChild(el);
		if (window.lucide && typeof window.lucide.createIcons === 'function') {
			window.lucide.createIcons({ root: el });
		}

		requestAnimationFrame(() => el.classList.add('is-visible'));
		haptic(type === 'success' ? 'success' : (type === 'danger' ? 'danger' : 'tap'));

		let dismissed = false;
		const dismissToast = () => {
			if (dismissed) return;
			dismissed = true;
			el.classList.remove('is-visible');
			el.classList.add('is-leaving');
			setTimeout(() => el.remove(), 240);
		};

		el.querySelector('.eemts-exec-toast-close')?.addEventListener('click', dismissToast);
		if (hasAction) {
			const actBtn = el.querySelector('.eemts-exec-toast-btn');
			actBtn?.addEventListener('click', () => {
				if (actBtn) {
					actBtn.disabled = true;
					actBtn.textContent = (opts && opts.busyLabel) ? String(opts.busyLabel) : 'Updating...';
				}
				try { opts.onAction(); } catch (e) {}
			});
		}

		const autoHide = !(opts && opts.autohide === false);
		let timerId = null;
		const startTimer = () => {
			if (!autoHide) return;
			timerId = setTimeout(dismissToast, Math.max(1500, Number(durationMs) || 4500));
		};
		el.addEventListener('mouseenter', () => { if (timerId) clearTimeout(timerId); });
		el.addEventListener('mouseleave', startTimer);
		startTimer();
	}

	async function shareContent({ title = 'EE Ministry Tracking System', text = '', url = window.location.href } = {}) {
		if (navigator.share) {
			try {
				await navigator.share({ title, text, url });
				return true;
			} catch (e) {
				if (e && e.name === 'AbortError') return false;
			}
		}
		try {
			const clipText = [title, text, url].filter(Boolean).join(' — ');
			if (navigator.clipboard && navigator.clipboard.writeText) {
				await navigator.clipboard.writeText(clipText);
				toast('Link copied to clipboard for sharing.', 'success');
				return true;
			}
		} catch (e) {}
		toast('Share link: ' + url, 'primary');
		return false;
	}

	function confirmDialog(title, message, confirmLabel = 'Confirm', isDanger = false) {
		if (window.EEMTS_ReactConfirm && typeof window.EEMTS_ReactConfirm.ask === 'function') {
			return window.EEMTS_ReactConfirm.ask(title, message, confirmLabel, isDanger);
		}
		return new Promise((resolve) => {
			const modalEl = document.getElementById('eemtsConfirmModal');
			if (!modalEl || !window.bootstrap) {
				resolve(true);
				return;
			}
			const titleEl = document.getElementById('eemts-confirm-title');
			const bodyEl = document.getElementById('eemts-confirm-body');
			const okBtn = document.getElementById('eemts-confirm-ok');
			const cancelBtn = document.getElementById('eemts-confirm-cancel');

			if (titleEl) titleEl.textContent = title || 'Please Confirm';
			if (bodyEl) bodyEl.textContent = message || '';
			if (okBtn) {
				okBtn.textContent = confirmLabel || 'Confirm';
				okBtn.className = isDanger ? 'btn btn-sm btn-danger fw-semibold' : 'btn btn-sm eemts-btn-primary fw-semibold';
			}

			// A Bootstrap modal or a React one (frontend/src/ui/Modal.tsx marks itself data-eemts-react-modal).
			const hasParentModal = document.querySelectorAll('.modal.show, [data-eemts-react-modal]').length > 0;
			if (hasParentModal) {
				modalEl.style.zIndex = '1085';
				setTimeout(() => {
					const backdrops = document.querySelectorAll('.modal-backdrop');
					const topBackdrop = backdrops[backdrops.length - 1];
					if (topBackdrop) topBackdrop.style.zIndex = '1080';
				}, 10);
			}

			let settled = false;
			const modal = window.bootstrap?.Modal.getOrCreateInstance(modalEl);

			const cleanup = (result) => {
				if (settled) return;
				settled = true;
				modalEl.style.zIndex = '';
				okBtn?.removeEventListener('click', onOk);
				cancelBtn?.removeEventListener('click', onCancel);
				modalEl.removeEventListener('hidden.bs.modal', onHidden);
				resolve(result);
			};

			const onOk = () => {
				cleanup(true);
				modal?.hide();
			};
			const onCancel = () => {
				cleanup(false);
				modal?.hide();
			};
			const onHidden = () => cleanup(false);

			okBtn?.addEventListener('click', onOk);
			cancelBtn?.addEventListener('click', onCancel);
			modalEl.addEventListener('hidden.bs.modal', onHidden);
			modal?.show();
		});
	}

		let languageCatalog = {
		'Core EE & Regional Ministry Languages': [
			'English (US)', 'English (UK)', 'French', 'African French', 'Portuguese', 'Spanish',
			'Arabic', 'Mandarin', 'Swahili', 'Kiswahili-Congo', 'Amharic', 'Oromo', 'Tigrinya',
			'Somali', 'Kirundi', 'Kinyarwanda', 'Luganda', 'Chichewa', 'Afrikaans', 'Zulu', 'Xhosa',
			'Sesotho', 'Setswana', 'Shona', 'Ndebele', 'Chitonga', 'Bemba', 'Nyanja', 'Malagasy',
			'Hausa', 'Yoruba', 'Igbo', 'Twi', 'Ewe', 'Ga', 'Moore', 'Bambara', 'Wolof', 'Lingala', 'Sango'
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
			'Turkish', 'Ukrainian', 'Urdu', 'Uzbek', 'Vietnamese'
		]
	};

	/* The language groups as data ({ group: [languages] }), for screens that build their own select. */
	function getLanguageCatalog() {
		const copy = {};
		Object.keys(languageCatalog).forEach((grp) => {
			copy[grp] = Array.isArray(languageCatalog[grp]) ? languageCatalog[grp].slice() : [];
		});
		return copy;
	}

	function setLanguageCatalog(catObj) {
		if (catObj && typeof catObj === 'object' && Object.keys(catObj).length > 0) {
			languageCatalog = catObj;
		}
		populateAllLanguageSelects();
	}

	function getLanguageOptionsHtml(selectedVal = 'English (US)') {
		const target = String(selectedVal || 'English (US)').trim();
		const seen = new Set();
		let html = '';
		Object.keys(languageCatalog).forEach((grp) => {
			const items = Array.isArray(languageCatalog[grp]) ? languageCatalog[grp] : [];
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

	function setLanguageSelectValue(el, val) {
		if (!el) return;
		const clean = String(val || 'English (US)').trim() || 'English (US)';
		el.innerHTML = getLanguageOptionsHtml(clean);
		el.value = clean;
		if (el.value !== clean) {
			const matchOpt = Array.from(el.options).find((o) => o.value.toLowerCase() === clean.toLowerCase());
			if (matchOpt) el.value = matchOpt.value;
		}
	}

	function populateAllLanguageSelects(root = document) {
		(root || document).querySelectorAll('select.eemts-language-select').forEach((sel) => {
			const cur = sel.value || sel.getAttribute('data-default-lang') || 'English (US)';
			setLanguageSelectValue(sel, cur);
		});
	}


	function renderQrCodeSvg(text, pixelSize = 176) {
		const data = new TextEncoder().encode(String(text || ''));
		const VERSIONS = [
			null,
			{ ver: 1, size: 21, dataBytes: 16, ecBytes: 10, align: [] },
			{ ver: 2, size: 25, dataBytes: 28, ecBytes: 16, align: [6, 18] },
			{ ver: 3, size: 29, dataBytes: 44, ecBytes: 26, align: [6, 22] },
			{ ver: 4, size: 33, dataBytes: 64, ecBytes: 36, align: [6, 26] },
			{ ver: 5, size: 37, dataBytes: 86, ecBytes: 48, align: [6, 30] },
			{ ver: 6, size: 41, dataBytes: 108, ecBytes: 64, align: [6, 34] },
		];
		let spec = null;
		for (let v = 1; v < VERSIONS.length; v++) {
			if (data.length + 2 <= VERSIONS[v].dataBytes) { spec = VERSIONS[v]; break; }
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
		for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

		const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
		const rsGenerator = (deg) => {
			let poly = [1];
			for (let i = 0; i < deg; i++) {
				const next = new Array(poly.length + 1).fill(0);
				for (let j = 0; j < poly.length; j++) {
					next[j] ^= poly[j];
					next[j + 1] ^= gfMul(poly[j], EXP[i]);
				}
				poly = next;
			}
			return poly;
		};
		const rsRemainder = (msg, gen) => {
			const res = new Uint8Array(gen.length - 1);
			for (let i = 0; i < msg.length; i++) {
				const factor = msg[i] ^ res[0];
				res.copyWithin(0, 1);
				res[res.length - 1] = 0;
				for (let j = 0; j < res.length; j++) {
					res[j] ^= gfMul(gen[j + 1], factor);
				}
			}
			return res;
		};

		const bits = [];
		const pushBits = (val, len) => {
			for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
		};
		pushBits(0b0100, 4);
		pushBits(data.length, 8);
		for (let i = 0; i < data.length; i++) pushBits(data[i], 8);
		const maxBits = spec.dataBytes * 8;
		pushBits(0, Math.min(4, maxBits - bits.length));
		while (bits.length % 8 !== 0) bits.push(0);
		const cw = [];
		for (let i = 0; i < bits.length; i += 8) {
			let b = 0;
			for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
			cw.push(b);
		}
		const pads = [0xec, 0x11];
		let pIdx = 0;
		while (cw.length < spec.dataBytes) {
			cw.push(pads[pIdx % 2]);
			pIdx++;
		}
		const ecc = rsRemainder(cw, rsGenerator(spec.ecBytes));
		const allBytes = cw.concat(Array.from(ecc));

		const N = spec.size;
		const mod = Array.from({ length: N }, () => new Int8Array(N));
		const isFunc = Array.from({ length: N }, () => new Uint8Array(N));
		const setFunc = (r, c, black) => {
			if (r >= 0 && r < N && c >= 0 && c < N) {
				mod[r][c] = black ? 2 : 1;
				isFunc[r][c] = 1;
			}
		};

		const drawFinder = (r0, c0) => {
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
					if (isFunc[r][c]) continue;
					for (let dr = -2; dr <= 2; dr++) {
						for (let dc = -2; dc <= 2; dc++) {
							setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
						}
					}
				}
			}
		}

		for (let i = 0; i <= 8; i++) {
			if (!isFunc[8][i]) setFunc(8, i, false);
			if (!isFunc[i][8]) setFunc(i, 8, false);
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
					if (!isFunc[r][c]) {
						let bit = 0;
						if (bitIdx < totalDataBits) {
							bit = (allBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
							bitIdx++;
						}
						const masked = ((r + c) % 2 === 0) ? (bit ^ 1) : bit;
						mod[r][c] = masked ? 2 : 1;
					}
				}
			}
			upward = !upward;
		}

		const fmtBits = 0x5412;
		const fCoords1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
		const fCoords2 = [[N-1,8],[N-2,8],[N-3,8],[N-4,8],[N-5,8],[N-6,8],[N-7,8],[8,N-8],[8,N-7],[8,N-6],[8,N-5],[8,N-4],[8,N-3],[8,N-2],[8,N-1]];
		for (let i = 0; i < 15; i++) {
			const b = ((fmtBits >>> i) & 1) === 1;
			mod[fCoords1[i][0]][fCoords1[i][1]] = b ? 2 : 1;
			mod[fCoords2[i][0]][fCoords2[i][1]] = b ? 2 : 1;
		}

		const quiet = 3;
		const total = N + quiet * 2;
		let rects = '';
		for (let r = 0; r < N; r++) {
			for (let c = 0; c < N; c++) {
				if (mod[r][c] === 2) {
					rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`;
				}
			}
		}
		return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges" role="img" aria-label="2FA QR Code"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#0f172a">${rects}</g></svg>`;
	}


	function haptic(kind = 'tap') {
		try {
			if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
			if (!navigator || typeof navigator.vibrate !== 'function') return;
			if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
			const patterns = {
				tap: 8,
				success: [10, 28, 12],
				warning: [16, 36, 16],
				danger: [22, 42, 22],
			};
			navigator.vibrate(patterns[kind] || 8);
		} catch (e) {}
	}


	/**
	 * Self-Aware Layout & Spatial Integrity Engine:
	 * Continuously verifies topbar height sync, prevents sibling control overlaps,
	 * and enforces EEMTS spatial & corner design tokens across desktop, tablet, and mobile.
	 */
	function runSpatialAudit() {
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
					const row = filtBtn.closest('.eemts-hero-action-row');
					if (row) row.style.flexWrap = 'wrap';
				}
			}
		} catch (e) {}
	}

	if (typeof window !== 'undefined' && !window.__eemtsLayoutGuardBound) {
		window.__eemtsLayoutGuardBound = true;
		window.addEventListener('resize', runSpatialAudit, { passive: true });
		window.addEventListener('orientationchange', runSpatialAudit, { passive: true });
		setTimeout(runSpatialAudit, 120);
	}


	/*
	 * Shared session credentials (6.9.1). The HttpOnly cookie is the primary transport. The token is
	 * also kept in sessionStorage (this tab only; cleared when the tab closes and on sign-out, never
	 * in localStorage) and sent as X-EEMTS-Session, so a refresh stays signed in on hosts or CDNs that
	 * strip the cookie on /wp-json/. The CSRF token and cache scope come from login, /bootstrap and
	 * /auth/heartbeat responses.
	 */
	(function initEemtsAuth() {
		if (window.EEMTS_Auth) return;
		try { localStorage.removeItem('eemts_session_token'); } catch (e) {}
		const TAB_KEY = 'eemts_tab_session';
		const mem = { token: '', csrf: '', scope: '' };
		try { mem.token = String(sessionStorage.getItem(TAB_KEY) || ''); } catch (e) {}
		window.EEMTS_Auth = {
			absorb(res) {
				if (!res || typeof res !== 'object') return;
				if (res.sessionToken) {
					mem.token = String(res.sessionToken);
					try { sessionStorage.setItem(TAB_KEY, mem.token); } catch (e) {}
				}
				if (res.csrfToken) mem.csrf = String(res.csrfToken);
				if (res.cacheScope) mem.scope = String(res.cacheScope);
			},
			getToken() { return mem.token; },
			getCsrf() { return mem.csrf; },
			getCacheScope() { return mem.scope; },
			clear() {
				mem.token = ''; mem.csrf = ''; mem.scope = '';
				try { sessionStorage.removeItem(TAB_KEY); } catch (e) {}
			},
			headers(method) {
				const h = {};
				if (mem.token) h['X-EEMTS-Session'] = mem.token;
				if (mem.scope) h['X-EEMTS-Cache-Scope'] = mem.scope;
				const m = String(method || 'GET').toUpperCase();
				if (mem.csrf && m !== 'GET' && m !== 'HEAD') h['X-EEMTS-CSRF'] = mem.csrf;
				return h;
			},
		};
	})();

	window.__EEMTS_MOD_VERSIONS = window.__EEMTS_MOD_VERSIONS || {};
	window.EEMTS_registerModuleVersion = function (modName, modVer) {
		try {
			window.__EEMTS_MOD_VERSIONS[modName] = modVer;
			const expected = (window.EEMTS_CONFIG && window.EEMTS_CONFIG.version) ? String(window.EEMTS_CONFIG.version) : '';
			if (expected && modVer && expected !== String(modVer) && !window.__eemtsVersionRecovering) {
				window.__eemtsVersionRecovering = true;
				const url = new URL(window.location.href);
				if (url.searchParams.get('_eemts_vrecover') !== expected) {
					if ('serviceWorker' in navigator) {
						navigator.serviceWorker.getRegistrations().then((regs) => {
							regs.forEach((r) => r.unregister().catch(() => {}));
						}).catch(() => {});
					}
					if ('caches' in window) {
						caches.keys().then((keys) => {
							keys.filter((k) => k.startsWith('eemts-')).forEach((k) => caches.delete(k).catch(() => {}));
						}).catch(() => {});
					}
					url.searchParams.set('_eemts_vrecover', expected);
					setTimeout(() => { window.location.replace(url.toString()); }, 120);
				}
			}
		} catch (e) {}
	};

	function isLowDataMode() {
		try {
			if (localStorage.getItem('eemts_data_saver') === '1') return true;
		} catch (e) {}
		return Boolean(window.EEMTS_Offline && typeof window.EEMTS_Offline.isLowBandwidth === 'function' && window.EEMTS_Offline.isLowBandwidth() && localStorage.getItem('eemts_data_saver') !== '0');
	}

	function setLowDataMode(enabled) {
		const on = Boolean(enabled);
		try {
			localStorage.setItem('eemts_data_saver', on ? '1' : '0');
		} catch (e) {}
		document.documentElement.classList.toggle('eemts-low-data-mode', on);
		const btn = document.getElementById('eemts-low-data-toggle-btn');
		if (btn) {
			btn.classList.toggle('is-active', on);
			btn.setAttribute('aria-pressed', on ? 'true' : 'false');
			btn.title = on ? 'Low-Data Mode ON (Tap to load full media)' : 'Enable Low-Data Mode (Save mobile bandwidth)';
		}
		return on;
	}

	function toggleLowDataMode() {
		const next = !isLowDataMode();
		setLowDataMode(next);
		toast(next ? 'Low-Data Mode enabled — heavy media paused until tapped.' : 'Low-Data Mode off — full media enabled.', 'primary');
		return next;
	}

	function showFieldError(inputEl, message) {
		if (!inputEl) return;
		inputEl.classList.add('is-invalid');
		inputEl.setAttribute('aria-invalid', 'true');
		const parent = inputEl.parentElement || inputEl;
		let errEl = parent.querySelector('.eemts-inline-field-error');
		if (!errEl) {
			errEl = document.createElement('div');
			errEl.className = 'eemts-inline-field-error';
			errEl.setAttribute('role', 'alert');
			inputEl.insertAdjacentElement('afterend', errEl);
		}
		errEl.textContent = String(message || 'Please check this field.');
		errEl.style.display = 'block';
	}

	function clearFieldErrors(rootEl) {
		const scope = rootEl || document;
		scope.querySelectorAll('.is-invalid').forEach((el) => {
			el.classList.remove('is-invalid');
			el.removeAttribute('aria-invalid');
		});
		scope.querySelectorAll('.eemts-inline-field-error').forEach((el) => {
			el.textContent = '';
			el.style.display = 'none';
		});
	}

	function setSubmitLoading(btnEl, isLoading, busyLabel = 'Saving...') {
		if (!btnEl) return;
		if (isLoading) {
			if (!btnEl.dataset.origHtml) {
				btnEl.dataset.origHtml = btnEl.innerHTML;
			}
			btnEl.disabled = true;
			btnEl.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span><span>${escapeHtml(busyLabel)}</span>`;
		} else {
			btnEl.disabled = false;
			if (btnEl.dataset.origHtml) {
				btnEl.innerHTML = btnEl.dataset.origHtml;
				delete btnEl.dataset.origHtml;
			}
		}
	}

	window.EEMTS_registerModuleVersion('ui', '6.9.1');

	// Keyboard access for clickable cards and rows rendered as <div role="button" tabindex="0">:
	// Enter and Space activate them like a real button. React screens handle their own keys,
	// so markup they own is skipped (legacy islands inside them are not).
	function activateRoleButtonOnKey(ev) {
		if (ev.defaultPrevented || ev.repeat || ev.altKey || ev.ctrlKey || ev.metaKey) return;
		if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
		const el = ev.target;
		if (!el || el.nodeType !== 1 || el.getAttribute('role') !== 'button') return;
		if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(el.tagName) || el.isContentEditable) return;
		if (el.closest('[data-eemts-react-root]') && !el.closest('[data-eemts-legacy-island]')) return;
		if (el.getAttribute('aria-disabled') === 'true') return;
		ev.preventDefault();
		el.click();
	}
	if (!window.__eemtsRoleButtonKeysBound) {
		window.__eemtsRoleButtonKeysBound = true;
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
		populateAllLanguageSelects
	};
})();
