window.EEMTS_Modals = (() => {
	let getProgramsFn = () => [];
	let getEditableNationsFn = () => [];
	let getContextFn = () => ({});
	let getCategoryLabelsFn = () => ({});
	let getInventoryFn = () => ({ byProgram: [] });
	let apiFetchFn = async () => ({});
	let onSavedFn = async () => {};

	let currentWsExistingStories = 0;
	let currentImplExistingStories = 0;
	let currentImplNextSemCode = '';

	function countWords(text) {
		const cleaned = String(text || '').trim();
		return cleaned ? cleaned.split(/\s+/).length : 0;
	}

	function updateInlineStoryVitality(prefix) {
		if (!window.EEMTS_Stories || !window.EEMTS_Stories.evaluateVitality) return;
		const recordType = prefix === 'impl' ? 'implementation' : 'workshop';
		const typeVal = document.getElementById(`${prefix}-story-type`)?.value || '';
		const arch = window.EEMTS_Stories.findArchetype(recordType, typeVal);
		const capVal = (document.getElementById(`${prefix}-story-caption`)?.value || '').trim();
		const quoteVal = (document.getElementById(`${prefix}-story-quote`)?.value || '').trim();
		const beatsObj = {};
		const chainArr = [];
		document.querySelectorAll(`.${prefix}-sg-q`).forEach((el) => {
			const bk = el.getAttribute('data-beat-key') || '';
			if (bk) beatsObj[bk] = el.value.trim();
			if (bk.startsWith('gen')) chainArr.push(el.value.trim());
		});

		const chainPrev = document.getElementById(`${prefix}-sg-chain-preview`);
		if (chainPrev) {
			if (arch.isMultiplication && window.EEMTS_Stories.renderMultiplicationChainVisual) {
				chainPrev.innerHTML = window.EEMTS_Stories.renderMultiplicationChainVisual(chainArr);
				chainPrev.style.display = 'block';
			} else {
				chainPrev.style.display = 'none';
			}
		}

		const vit = window.EEMTS_Stories.evaluateVitality({
			caption: capVal,
			quote: quoteVal,
			beats: arch.isMultiplication ? { chain: chainArr } : beatsObj,
			isMult: Boolean(arch.isMultiplication),
			minWords: 30,
		});
		document.getElementById(`${prefix}-v-human`)?.classList.toggle('is-lit', vit.hasHuman);
		document.getElementById(`${prefix}-v-arc`)?.classList.toggle('is-lit', vit.hasArc);
		document.getElementById(`${prefix}-v-detail`)?.classList.toggle('is-lit', vit.hasDetail);
		document.getElementById(`${prefix}-v-voice`)?.classList.toggle('is-lit', vit.hasVoice);
	}

	function syncInlineStoryArchetypeUi(prefix) {
		const recordType = prefix === 'impl' ? 'implementation' : 'workshop';
		const typeSel = document.getElementById(`${prefix}-story-type`);
		const grid = document.getElementById(`${prefix}-sg-beats-grid`);
		const helperTitle = document.getElementById(`${prefix}-sg-helper-title`);
		const exDrawer = document.getElementById(`${prefix}-sg-example-drawer`);
		if (!typeSel || !grid || !window.EEMTS_Stories) return;
		const esc = window.EEMTS_UI.escapeHtml;
		const arch = window.EEMTS_Stories.findArchetype(recordType, typeSel.value);
		if (helperTitle) {
			helperTitle.textContent = arch.isMultiplication
				? 'Step 1: 2 Timothy 2:2 Spiritual Multiplication Chain (Gen 1 → Gen 4)'
				: `Step 1: Guided Beats — ${arch.title}`;
		}
		if (exDrawer) {
			exDrawer.innerHTML = `
				<div class="small fw-bold eemts-text-blue mb-2">How to bring a “${esc(arch.title)}” story to life:</div>
				<div class="eemts-ex-dry mb-2"><span class="eemts-coach-badge-avoid">DRY REPORT</span> <span>${esc(arch.dryExample)}</span></div>
				<div class="eemts-ex-vivid"><span class="eemts-coach-badge-do">LIVING STORY</span> <span>${esc(arch.vividExample)}</span></div>
			`;
		}
		grid.innerHTML = arch.beats.map((b) => `
			<div class="col-12">
				<div class="eemts-beat-card ${arch.isMultiplication ? 'is-mult-beat' : ''}">
					<label class="form-label small fw-bold text-dark mb-1 d-block">${esc(b.label)}</label>
					<textarea class="form-control eemts-beat-textarea ${prefix}-sg-q" data-beat-key="${b.key}" rows="3" placeholder="${esc(b.placeholder)}"></textarea>
				</div>
			</div>
		`).join('');
		grid.querySelectorAll(`.${prefix}-sg-q`).forEach((ta) => {
			ta.addEventListener('input', () => {
				ta.style.height = 'auto';
				ta.style.height = `${Math.max(82, ta.scrollHeight)}px`;
				updateInlineStoryVitality(prefix);
			});
		});
		updateInlineStoryVitality(prefix);
	}

	function populateInlineStorySelects(prefix, category = 'adult') {
		if (!window.EEMTS_Stories) return;
		const recordType = prefix === 'impl' ? 'implementation' : 'workshop';
		const typeSel = document.getElementById(`${prefix}-story-type`);
		const roleSel = document.getElementById(`${prefix}-story-role`);
		const esc = window.EEMTS_UI.escapeHtml;
		if (typeSel) {
			const archs = window.EEMTS_Stories.getArchetypes(recordType);
			const prev = typeSel.value;
			typeSel.innerHTML = archs.map((a) => `<option value="${esc(a.key)}">${esc(a.title)}</option>`).join('');
			if (prev && archs.some((a) => a.key === prev)) typeSel.value = prev;
		}
		if (roleSel) {
			const roles = window.EEMTS_Stories.getSubjectRoles(category, recordType);
			roleSel.innerHTML = roles.map((r) => `<option value="${esc(r.key)}">${esc(r.label)}</option>`).join('');
		}
		syncInlineStoryArchetypeUi(prefix);
	}

	function wireInlineStoryHelpers(prefix) {
		const capEl = document.getElementById(`${prefix}-story-caption`);
		const badgeEl = document.getElementById(`${prefix}-story-word-badge`);
		const updateWords = () => {
			if (!capEl || !badgeEl) return;
			const w = countWords(capEl.value);
			badgeEl.textContent = `${w} / 30 words`;
			badgeEl.className = w >= 30 ? 'eemts-badge-green' : 'eemts-badge-gold';
		};
		capEl?.addEventListener('input', () => { updateWords(); updateInlineStoryVitality(prefix); });
		document.getElementById(`${prefix}-story-quote`)?.addEventListener('input', () => updateInlineStoryVitality(prefix));
		document.getElementById(`${prefix}-sg-example-btn`)?.addEventListener('click', () => { const d = document.getElementById(`${prefix}-sg-example-drawer`); if (d) d.style.display = d.style.display === 'none' ? 'block' : 'none'; });

		document.getElementById(`${prefix}-story-type`)?.addEventListener('change', () => syncInlineStoryArchetypeUi(prefix));

		document.getElementById(`${prefix}-story-mic`)?.addEventListener('click', (e) => {
			if (window.EEMTS_Stories && window.EEMTS_Stories.startVoiceDictation) {
				window.EEMTS_Stories.startVoiceDictation(capEl, e.currentTarget);
			}
		});

		document.getElementById(`${prefix}-sg-compile`)?.addEventListener('click', () => {
			const parts = Array.from(document.querySelectorAll(`.${prefix}-sg-q`))
				.map((el) => el.value.trim())
				.filter(Boolean);
			if (!parts.length) {
				window.EEMTS_UI.toast('Enter answers in at least one guided beat first.', 'warning');
				return;
			}
			if (capEl) {
				capEl.value = parts.join('\n\n');
				updateWords();
				updateInlineStoryVitality(prefix);
			}
		});

		document.getElementById(`${prefix}-story-photos`)?.addEventListener('change', (e) => {
			const prev = document.getElementById(`${prefix}-story-photo-prev`);
			if (!prev) return;
			prev.innerHTML = '';
			Array.from(e.target.files || []).slice(0, 6).forEach((f) => {
				const img = document.createElement('img');
				img.src = URL.createObjectURL(f);
				img.style.cssText = 'width:46px;height:46px;object-fit:cover;border-radius:8px;border:1px solid #c7c8ca;';
				prev.appendChild(img);
			});
		});

		document.getElementById(`${prefix}-story-videos`)?.addEventListener('change', (e) => {
			const info = document.getElementById(`${prefix}-story-video-info`);
			if (!info) return;
			const files = Array.from(e.target.files || []);
			const mb = (files.reduce((s, f) => s + (f.size || 0), 0) / (1024 * 1024)).toFixed(2);
			info.textContent = files.length ? `${files.length} video(s) selected (${mb} MB)` : 'Separate optional video field (max 40MB total)';
		});

		document.querySelectorAll(`input[name="${prefix}ConsentStatus"]`).forEach((rad) => {
			rad.addEventListener('change', () => {
				const wrap = document.getElementById(`${prefix}-consent-notes-wrap`);
				if (wrap) wrap.style.display = rad.value === 'context' ? 'block' : 'none';
			});
		});
	}

	function resetInlineStoryFields(prefix, existingCount, category = 'adult') {
		populateInlineStorySelects(prefix, category);
		const cap = document.getElementById(`${prefix}-story-caption`);
		const titleEl = document.getElementById(`${prefix}-story-title`);
		const quoteEl = document.getElementById(`${prefix}-story-quote`);
		const ph = document.getElementById(`${prefix}-story-photos`);
		const vid = document.getElementById(`${prefix}-story-videos`);
		const prev = document.getElementById(`${prefix}-story-photo-prev`);
		const notes = document.getElementById(`${prefix}-consent-notes`);
		const notesWrap = document.getElementById(`${prefix}-consent-notes-wrap`);
		const badge = document.getElementById(`${prefix}-story-word-badge`);

		if (cap) cap.value = '';
		if (titleEl) titleEl.value = '';
		if (quoteEl) quoteEl.value = '';
		if (ph) ph.value = '';
		if (vid) vid.value = '';
		if (prev) prev.innerHTML = '';
		if (notes) notes.value = '';
		if (notesWrap) notesWrap.style.display = 'none';
		document.querySelectorAll(`input[name="${prefix}ConsentStatus"]`).forEach((r) => { r.checked = false; });
		document.querySelectorAll(`.${prefix}-sg-q`).forEach((el) => { el.value = ''; });
		if (badge) {
			badge.textContent = existingCount > 0 ? 'Story on file' : '0 / 30 words';
			badge.className = existingCount > 0 ? 'eemts-badge-green' : 'eemts-badge-gold';
		}

		const exBanner = document.getElementById(`${prefix}-story-existing-banner`);
		const exText = document.getElementById(`${prefix}-story-existing-text`);
		const newFields = document.getElementById(`${prefix}-story-new-fields`);
		if (existingCount > 0) {
			if (exBanner) exBanner.style.display = 'block';
			if (exText) exText.textContent = `Story already submitted (${existingCount} story/stories on file). Use the Stories button on the table to review or add Story 02+ in EE Story Studio.`;
			if (newFields) newFields.style.display = 'none';
		} else {
			if (exBanner) exBanner.style.display = 'none';
			if (newFields) newFields.style.display = 'block';
		}
	}

	async function validateAndCollectInlineStory(prefix, existingCount, labelWord) {
		if (existingCount > 0) {
			return [];
		}
		const caption = (document.getElementById(`${prefix}-story-caption`)?.value || '').trim();
		const photoFiles = Array.from(document.getElementById(`${prefix}-story-photos`)?.files || []);
		const videoFiles = Array.from(document.getElementById(`${prefix}-story-videos`)?.files || []);

		if (!caption || countWords(caption) < 30) {
			window.EEMTS_UI.toast(`Story Required Before ${labelWord}: Please share at least 30 words in your own voice.`, 'warning');
			document.getElementById(`${prefix}-story-caption`)?.focus();
			return null;
		}
		if (photoFiles.length === 0) {
			window.EEMTS_UI.toast(`Photo Required Before ${labelWord}: Please upload at least 1 photo before submitting.`, 'warning');
			document.getElementById(`${prefix}-story-photos`)?.focus();
			return null;
		}

		const checkedConsent = document.querySelector(`input[name="${prefix}ConsentStatus"]:checked`);
		const consentStatus = checkedConsent ? checkedConsent.value : '';
		const consentNotes = (document.getElementById(`${prefix}-consent-notes`)?.value || '').trim();
		if (!consentStatus) {
			window.EEMTS_UI.toast('Permission Required: Please select Yes, No, or Conditional Context for photo/video & name sharing.', 'warning');
			return null;
		}
		if (consentStatus === 'context' && !consentNotes) {
			window.EEMTS_UI.toast('Please provide details in the Permission Context box.', 'warning');
			document.getElementById(`${prefix}-consent-notes`)?.focus();
			return null;
		}

		const submitBtnEl = document.getElementById(`${prefix}-submit-btn`);
		const encoded = [];
		for (let idx = 0; idx < photoFiles.length; idx++) {
			if (submitBtnEl) {
				submitBtnEl.textContent = `Compressing photo ${idx + 1} of ${photoFiles.length}...`;
			}
			const comp = await window.EEMTS_UI.compressImageFile(photoFiles[idx], 1080, 0.80);
			comp.is_cover = idx === 0;
			encoded.push(comp);
		}
		if (submitBtnEl) {
			submitBtnEl.textContent = 'Saving Record...';
		}
		let totalBytes = encoded.reduce((s, f) => s + (f.size || 0), 0);
		for (const vf of videoFiles) {
			totalBytes += (vf.size || 0);
			if (totalBytes > 40 * 1024 * 1024) {
				window.EEMTS_UI.toast('Total uploaded media exceeds the 40MB limit.', 'danger');
				return null;
			}
			encoded.push(await window.EEMTS_UI.compressImageFile(vf));
		}

		const storyType = document.getElementById(`${prefix}-story-type`)?.value || '';
		const subjectRole = document.getElementById(`${prefix}-story-role`)?.value || '';
		const storyTitle = (document.getElementById(`${prefix}-story-title`)?.value || '').trim();
		const directQuote = (document.getElementById(`${prefix}-story-quote`)?.value || '').trim();
		const beatsObj = {};
		const chainArr = [];
		document.querySelectorAll(`.${prefix}-sg-q`).forEach((el) => {
			const bk = el.getAttribute('data-beat-key') || '';
			const v = el.value.trim();
			if (bk) beatsObj[bk] = v;
			if (bk.startsWith('gen')) chainArr.push(v);
		});
		if (storyType === 'spiritual_multiplication') {
			beatsObj.chain = chainArr;
		}

		return [{
			story_number: 1,
			story_type: storyType,
			subject_role: subjectRole,
			story_title: storyTitle,
			direct_quote: directQuote,
			multiplication_depth: storyType === 'spiritual_multiplication' ? chainArr.filter(Boolean).length : 0,
			structured_beats: beatsObj,
			caption,
			checklist: Array.from(document.querySelectorAll(`.${prefix}-sg-q`)).map((el) => el.getAttribute('placeholder') || ''),
			consent_status: consentStatus,
			consent_notes: consentNotes,
			safeguarding_confirmed: true,
			files: encoded,
		}];
	}

	function wireDirtyModalGuard(modalId, submitFn) {
		const modalEl = document.getElementById(modalId);
		if (!modalEl) return;
		modalEl.addEventListener('input', () => { modalEl.dataset.dirty = '1'; });
		modalEl.addEventListener('change', () => { modalEl.dataset.dirty = '1'; });
		modalEl.addEventListener('keydown', (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && typeof submitFn === 'function') {
				e.preventDefault();
				submitFn();
			}
		});
		modalEl.addEventListener('hide.bs.modal', async (e) => {
			if (modalEl.dataset.dirty === '1') {
				e.preventDefault();
				const ok = await window.EEMTS_UI.confirmDialog('Discard Unsaved Changes?', 'You have unsaved changes. Are you sure you want to close without saving?', 'Discard', true);
				if (ok) {
					modalEl.dataset.dirty = '';
					window.bootstrap?.Modal.getInstance(modalEl)?.hide();
				}
			}
		});
	}

	function clearModalDirtyAndHide(modalId) {
		const modalEl = document.getElementById(modalId);
		if (modalEl) {
			modalEl.dataset.dirty = '';
			window.bootstrap?.Modal.getInstance(modalEl)?.hide();
		}
	}

	function init({ getPrograms, getEditableNations, getContext, getCategoryLabels, getInventory, apiFetch, onSaved }) {
		getProgramsFn = getPrograms;
		getEditableNationsFn = getEditableNations;
		if (typeof getContext === 'function') getContextFn = getContext;
		if (typeof getInventory === 'function') getInventoryFn = getInventory;
		getCategoryLabelsFn = getCategoryLabels;
		apiFetchFn = apiFetch;
		onSavedFn = onSaved;

		document.getElementById('ws-status')?.addEventListener('change', syncWorkshopConditionalFields);
		document.getElementById('ws-program')?.addEventListener('change', syncWorkshopMaterialLabelsOnly);
		document.getElementById('ws-nation')?.addEventListener('change', () => {
			populateDeepHierarchyModalSelects(
				'ws',
				document.getElementById('ws-nation')?.value || '',
				document.getElementById('ws-program')?.value || 0
			);
		});
		document.getElementById('ws-submit-btn')?.addEventListener('click', submitWorkshop);

		document.getElementById('impl-status')?.addEventListener('change', syncImplConditionalFields);
		document.getElementById('impl-program')?.addEventListener('change', () => {
			syncImplDynamicLabels();
			updateImplStockHint();
			populateDeepHierarchyModalSelects(
				'impl',
				document.getElementById('impl-nation')?.value || '',
				document.getElementById('impl-program')?.value || 0,
				Number(document.getElementById('impl-zone')?.value || 0),
				document.getElementById('impl-source-ws')?.value || ''
			);
		});
		document.getElementById('impl-nation')?.addEventListener('change', () => {
			populateDeepHierarchyModalSelects(
				'impl',
				document.getElementById('impl-nation')?.value || '',
				document.getElementById('impl-program')?.value || 0,
				0,
				'',
				Number(document.getElementById('impl-curriculum-level')?.value || 0)
			);
		});
		document.getElementById('impl-nat-issued-flag')?.addEventListener('change', () => { syncImplDynamicLabels(); updateImplStockHint(); });
		document.getElementById('impl-ab-issued')?.addEventListener('input', updateImplStockHint);
		document.getElementById('impl-cont-yes')?.addEventListener('change', syncImplConditionalFields);
		document.getElementById('impl-cont-no')?.addEventListener('change', syncImplConditionalFields);
		document.getElementById('impl-submit-btn')?.addEventListener('click', submitImplementation);

		wireDirtyModalGuard('eemtsWorkshopModal', submitWorkshop);
		wireDirtyModalGuard('eemtsImplModal', submitImplementation);
		wireDirtyModalGuard('eemtsRestockModal', submitRestock);
		wireDirtyModalGuard('eemtsAddBooksModal', submitAddBooks);
		wireDirtyModalGuard('eemtsHfkGuidanceModal', submitHfkGuidance);

		document.getElementById('rs-program')?.addEventListener('change', syncRestockMaterialLabels);
		document.getElementById('rs-submit-btn')?.addEventListener('click', submitRestock);
		document.getElementById('ab-program')?.addEventListener('change', syncAddBooksMaterialLabels);
		document.getElementById('ab-submit-btn')?.addEventListener('click', submitAddBooks);
		document.getElementById('hfk-guid-fill-preset')?.addEventListener('click', insertHfkGuidancePreset);
		document.getElementById('hfk-guid-submit-btn')?.addEventListener('click', submitHfkGuidance);

		wireInlineStoryHelpers('ws');
		wireInlineStoryHelpers('impl');
	}

	function findProgram(id) {
		const progs = getProgramsFn();
		return progs.find((p) => Number(p.id) === Number(id)) || progs[0] || null;
	}

	function populateDeepHierarchyModalSelects(prefix, nationName, progId, selectedZoneId = 0, selectedSrcWs = '', selectedLevelId = 0) {
		const dh = window.EEMTS_DEEP_HIERARCHY || { zones: [], programLevels: [], workshops: [], custody: [] };
		const zSel = document.getElementById(`${prefix}-zone`);
		if (zSel) {
			const natZones = (dh.zones || []).filter((z) => String(z.nation_name || '').toLowerCase() === String(nationName || '').toLowerCase());
			zSel.innerHTML = '<option value="0">Default Scope</option>' + natZones.map((z) => {
				const sel = Number(z.id) === Number(selectedZoneId) ? ' selected' : '';
				return `<option value="${Number(z.id)}"${sel}>${window.EEMTS_UI.escapeHtml(z.name)}</option>`;
			}).join('');
		}
		if (prefix === 'impl') {
			const wsSel = document.getElementById('impl-source-ws');
			if (wsSel) {
				const natWs = (dh.workshops || []).filter((w) => String(w.nation || '').toLowerCase() === String(nationName || '').toLowerCase());
				wsSel.innerHTML = '<option value="">— Optional: Link Originating Workshop —</option>' + natWs.map((w) => {
					const sel = String(w.code) === String(selectedSrcWs) ? ' selected' : '';
					return `<option value="${window.EEMTS_UI.escapeHtml(w.code)}"${sel}>${window.EEMTS_UI.escapeHtml(w.code + ' — ' + (w.host || w.location || '') + ' (' + (w.startDate || '') + ')')}</option>`;
				}).join('');
			}
			const lvSel = document.getElementById('impl-curriculum-level');
			if (lvSel) {
				const pLevels = (dh.programLevels || []).filter((l) => Number(l.program_id) === Number(progId));
				lvSel.innerHTML = '<option value="0">Standard Program Level</option>' + pLevels.map((l) => {
					const sel = Number(l.id) === Number(selectedLevelId) ? ' selected' : '';
					return `<option value="${Number(l.id)}"${sel}>${window.EEMTS_UI.escapeHtml(l.level_name)}</option>`;
				}).join('');
			}
		}
	}

	function isHfkProgramObj(prog) {
		if (!prog) return false;
		const pref = String(prog.code_prefix || '').toUpperCase().trim();
		const nm = String(prog.name || '').toLowerCase().trim();
		return pref === 'HFK' || nm.indexOf('hope for kids') !== -1;
	}

	function fillProgramAndNationSelects(progEl, nationEl, activeProgId, activeNation) {
		const progs = getProgramsFn();
		const nations = getEditableNationsFn();

		if (progEl) {
			progEl.innerHTML = progs.map((p) => `<option value="${Number(p.id)}">${window.EEMTS_UI.escapeHtml(p.name)} (${window.EEMTS_UI.escapeHtml(p.category)})</option>`).join('');
			if (activeProgId) progEl.value = String(activeProgId);
		}
		if (nationEl) {
			nationEl.innerHTML = nations.map((n) => `<option value="${window.EEMTS_UI.escapeHtml(n)}">${window.EEMTS_UI.escapeHtml(window.EEMTS_UI.nationWithFlag(n))}</option>`).join('');
			if (activeNation && nations.includes(activeNation)) nationEl.value = activeNation;
		}
	}

	/* The React record forms (when enabled) take over; any failure falls through to the legacy modal. */
	function openInReact(method, args) {
		const forms = window.EEMTS_ReactForms;
		if (!forms || typeof forms[method] !== 'function') return false;
		try {
			return forms[method](...args) === true;
		} catch (err) {
			console.error('[EEMTS React] form failed; using the legacy form instead.', err);
			return false;
		}
	}

	/* Runs the portal's after-save step (refresh, story builder prompt) for forms saved outside this module. */
	async function notifySaved(meta) {
		await onSavedFn(meta);
	}

	function openWorkshopModal(existingRow = null, defaultProgId = 0, defaultNation = '', opts = {}) {
		if (openInReact('openWorkshop', [existingRow, defaultProgId, defaultNation, opts])) return;
		const form = document.getElementById('eemtsWorkshopForm');
		if (!form) return;
		form.reset();
		window.EEMTS_UI.setLanguageSelectValue(document.getElementById('ws-language'), 'English (US)');

		const nations = getEditableNationsFn();
		if (!nations.length) {
			window.EEMTS_UI.toast('Your role has read-only access for the selected jurisdiction.', 'warning');
			return;
		}

		currentWsExistingStories = existingRow ? (Number(existingRow.storyCount) || 0) : 0;
		const wsProgObj = findProgram(existingRow ? existingRow.programId : defaultProgId);
		resetInlineStoryFields('ws', currentWsExistingStories, wsProgObj ? wsProgObj.category : 'adult');

		fillProgramAndNationSelects(
			document.getElementById('ws-program'),
			document.getElementById('ws-nation'),
			existingRow ? existingRow.programId : defaultProgId,
			existingRow ? existingRow.nation : defaultNation
		);

		document.getElementById('ws-mode').value = existingRow ? 'edit' : 'add';
		document.getElementById('ws-code').value = existingRow ? existingRow.code : '';
		document.getElementById('ws-modal-title').textContent = existingRow ? `Edit Workshop — ${existingRow.code}` : 'Add Workshop';

		if (existingRow) {
			document.getElementById('ws-start').value = existingRow.startDate || '';
			document.getElementById('ws-end').value = existingRow.endDate || '';
			document.getElementById('ws-host').value = existingRow.host || '';
			document.getElementById('ws-location').value = existingRow.location || '';
			document.getElementById('ws-churches').value = existingRow.churches || 0;
			document.getElementById('ws-participants').value = existingRow.participants || 0;
			window.EEMTS_UI.setLanguageSelectValue(document.getElementById('ws-language'), existingRow.language || 'English (US)');
			document.getElementById('ws-status').value = existingRow.status === 'Pending' ? 'Scheduled' : (existingRow.status || 'Scheduled');
			document.getElementById('ws-tb-used').value = existingRow.tbUsed || 0;
			document.getElementById('ws-ab-used').value = existingRow.abUsed || 0;
			document.getElementById('ws-ab-impl').value = existingRow.abImpl || 0;
			const tpEl = document.getElementById('ws-trainee-paid-books');
			if (tpEl) tpEl.value = existingRow.traineePaidBooks || 0;
			document.getElementById('ws-cancel-reason').value = existingRow.cancelReason || '';
		} else if (opts && opts.startDate) {
			const wsStartEl = document.getElementById('ws-start');
			if (wsStartEl) wsStartEl.value = String(opts.startDate);
		}

		syncWorkshopConditionalFields();
		syncWorkshopMaterialLabelsOnly();
		populateDeepHierarchyModalSelects(
			'ws',
			document.getElementById('ws-nation')?.value || defaultNation,
			document.getElementById('ws-program')?.value || defaultProgId,
			existingRow ? (existingRow.zoneId || 0) : 0
		);
		const wsModalEl = document.getElementById('eemtsWorkshopModal');
		if (wsModalEl) wsModalEl.dataset.dirty = '';
		window.bootstrap?.Modal.getOrCreateInstance(wsModalEl)?.show();
	}

	function syncWorkshopConditionalFields() {
		const st = document.getElementById('ws-status')?.value || 'Scheduled';
		document.getElementById('ws-completed-box').style.display = st === 'Completed' ? 'block' : 'none';
		document.getElementById('ws-story-gate-box').style.display = st === 'Completed' ? 'block' : 'none';
		document.getElementById('ws-cancel-box').style.display = st === 'Cancelled' ? 'block' : 'none';
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
	}

	function syncWorkshopMaterialLabelsOnly() {
		const prog = findProgram(document.getElementById('ws-program')?.value);
		const cfg = (prog && prog.data_collection_config) || {};
		const labels = getCategoryLabelsFn(prog ? prog.category : 'adult');

		const pName = cfg.primary_material_name || "Teacher's Book (TB)";
		const sName = cfg.secondary_material_name || 'Activity Book (AB)';
		const pRatio = Number(cfg.primary_per_trainee ?? 1);
		const sRatio = Number(cfg.secondary_per_trainee ?? 1);

		const lblPart = document.getElementById('ws-lbl-participants');
		const lblP = document.getElementById('ws-lbl-primary-mat');
		const lblS = document.getElementById('ws-lbl-secondary-mat');
		const lblImpl = document.getElementById('ws-lbl-impl-mat');

		const isHfk = isHfkProgramObj(prog);
		const isSingleBook = Boolean(cfg.single_book_only || sRatio <= 0 || !sName);
		if (lblPart) lblPart.textContent = isHfk ? 'Teachers / Trainees Trained *' : `${labels.participant_term} Trained *`;
		if (currentWsExistingStories === 0) populateInlineStorySelects('ws', prog ? prog.category : 'adult');

		const boxHead = document.getElementById('ws-mat-box-heading');
		const boxSub = document.getElementById('ws-mat-box-sub');
		if (boxHead) {
			boxHead.textContent = isHfk
				? 'Hope for Kids Materials Dispensed (TBs Used · ABs Used · AB Implementation)'
				: `${prog ? prog.name : 'Program'} Materials Given vs. Trainee-Purchased Books`;
		}
		if (boxSub) {
			boxSub.textContent = isHfk
				? 'All three fields deduct from national Hope for Kids warehouse stock.'
				: 'Books supplied by the national ministry deduct from national warehouse stock; Books Paid by Trainee are recorded separately.';
		}

		if (lblP) lblP.textContent = isHfk ? `TBs Used (${pRatio}x)` : `${pName} Given by National (${pRatio}x)`;
		if (lblS) lblS.textContent = isHfk ? `ABs Used (${sRatio}x)` : `${sName || 'Secondary Book'} Given by National (${sRatio}x)`;
		if (lblImpl) lblImpl.textContent = 'AB Implementation';

		const abUsedInp = document.getElementById('ws-ab-used');
		const abImplCol = document.getElementById('ws-ab-impl-col');
		const paidCol = document.getElementById('ws-trainee-paid-col');
		if (abUsedInp && abUsedInp.parentElement) abUsedInp.parentElement.style.display = isSingleBook ? 'none' : '';
		if (abImplCol) abImplCol.style.display = isHfk ? '' : 'none';
		if (paidCol) paidCol.style.display = isHfk ? 'none' : '';
	}

	async function submitWorkshop() {
		const form = document.getElementById('eemtsWorkshopForm');
		if (!form.checkValidity()) {
			form.reportValidity();
			return;
		}
		const start = document.getElementById('ws-start').value;
		const end = document.getElementById('ws-end').value;
		if (start && end && end < start) {
			window.EEMTS_UI.toast('End Date cannot be earlier than Start Date.', 'danger');
			return;
		}
		const churches = Number(document.getElementById('ws-churches').value || 0);
		const participants = Number(document.getElementById('ws-participants').value || 0);
		if (participants > 150 && !(await window.EEMTS_UI.confirmDialog('Verify High Attendance', `You entered ${participants} trainees. Please confirm this figure is accurate.`, 'Yes, Confirm'))) {
			return;
		}
		const status = document.getElementById('ws-status').value;
		if (status === 'Completed' && (participants === 0 || churches === 0)) {
			if (!(await window.EEMTS_UI.confirmDialog('Verify Completed Counts', `You are marking this workshop Completed with ${churches} church(es) and ${participants} trainee(s). Continue saving?`, 'Yes, Save'))) {
				return;
			}
		}
		const cancelReason = document.getElementById('ws-cancel-reason').value.trim();
		if (status === 'Cancelled' && !cancelReason) {
			window.EEMTS_UI.toast('Please provide a cancellation reason.', 'warning');
			return;
		}

		const btn = document.getElementById('ws-submit-btn');
		btn.disabled = true;
		btn.textContent = 'Validating & Saving...';
		try {
			let storiesPayload = [];
			if (status === 'Completed') {
				storiesPayload = await validateAndCollectInlineStory('ws', currentWsExistingStories, 'Completion');
				if (storiesPayload === null) {
					btn.disabled = false;
					btn.textContent = 'Save Workshop';
					return;
				}
			}

			const progId = Number(document.getElementById('ws-program').value);
			const res = await apiFetchFn('/workshops', {
				method: 'POST',
				body: JSON.stringify({
					mode: document.getElementById('ws-mode').value,
					code: document.getElementById('ws-code').value,
					programId: progId,
					nation: document.getElementById('ws-nation').value,
					zoneId: Number(document.getElementById('ws-zone')?.value || 0),
					startDate: start,
					endDate: end,
					host: document.getElementById('ws-host').value.trim(),
					location: document.getElementById('ws-location').value.trim(),
					churches,
					participants,
					language: document.getElementById('ws-language').value.trim(),
					status,
					tbUsed: Number(document.getElementById('ws-tb-used').value || 0),
					abUsed: Number(document.getElementById('ws-ab-used').value || 0),
					abImpl: Number(document.getElementById('ws-ab-impl').value || 0),
					traineePaidBooks: Number(document.getElementById('ws-trainee-paid-books')?.value || 0),
					reason: cancelReason,
					stories: storiesPayload,
				}),
			});
			clearModalDirtyAndHide('eemtsWorkshopModal');
			if (res && res.queued) {
				window.EEMTS_UI.toast('Saved offline — queued for automatic sync when connection returns.', 'warning');
			} else {
				window.EEMTS_UI.toast(status === 'Completed' ? 'Workshop & story saved successfully!' : 'Workshop saved successfully.', 'success');
			}
			await onSavedFn({ type: 'workshop', status, code: res?.code || '', programId: progId });
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Error saving workshop.', 'danger');
		} finally {
			btn.disabled = false;
			btn.textContent = 'Save Workshop';
		}
	}

	let prevImplStatusBeforeEdit = '';

	function openImplementationModal(existingRow = null, defaultProgId = 0, defaultNation = '', opts = {}) {
		if (openInReact('openImplementation', [existingRow, defaultProgId, defaultNation, opts])) return;
		const form = document.getElementById('eemtsImplForm');
		if (!form) return;
		form.reset();

		const nations = getEditableNationsFn();
		if (!nations.length) {
			window.EEMTS_UI.toast('Your role has read-only access for the selected jurisdiction.', 'warning');
			return;
		}

		currentImplExistingStories = existingRow ? (Number(existingRow.storyCount) || 0) : 0;
		currentImplNextSemCode = existingRow ? String(existingRow.nextSemesterCode || '') : '';
		const implProgObj = findProgram(existingRow ? existingRow.programId : defaultProgId);
		resetInlineStoryFields('impl', currentImplExistingStories, implProgObj ? implProgObj.category : 'adult');

		fillProgramAndNationSelects(
			document.getElementById('impl-program'),
			document.getElementById('impl-nation'),
			existingRow ? existingRow.programId : defaultProgId,
			existingRow ? existingRow.nation : defaultNation
		);

		document.getElementById('impl-mode').value = existingRow ? 'edit' : 'add';
		document.getElementById('impl-code').value = existingRow ? existingRow.code : '';
		document.getElementById('impl-modal-title').textContent = existingRow ? `Edit Implementation — ${existingRow.code}` : 'Add Implementation';

		if (existingRow) {
			document.getElementById('impl-church').value = existingRow.church || '';
			document.getElementById('impl-location').value = existingRow.location || '';
			document.getElementById('impl-coord-name').value = existingRow.coordName || '';
			document.getElementById('impl-coord-phone').value = existingRow.coordPhone || '';
			document.getElementById('impl-coord-email').value = existingRow.coordEmail || '';
			document.getElementById('impl-semester').value = existingRow.semester || '1';
			window.EEMTS_UI.setLanguageSelectValue(document.getElementById('impl-language'), existingRow.language || 'English (US)');
			document.getElementById('impl-start').value = existingRow.startDate || '';
			document.getElementById('impl-grad-date').value = existingRow.distDate || '';
			document.getElementById('impl-status').value = existingRow.status || 'Scheduled';
			document.getElementById('impl-target').value = existingRow.targetChildren || 0;
			document.getElementById('impl-enrolled').value = existingRow.actualEnrolled || 0;
			document.getElementById('impl-grad').value = existingRow.gradChildren || 0;
			document.getElementById('impl-ab-issued').value = existingRow.abIssued || 0;
			document.getElementById('impl-ab-used').value = existingRow.abUsed || 0;
			const natFlagEl = document.getElementById('impl-nat-issued-flag');
			if (natFlagEl) {
				natFlagEl.value = (existingRow.materialsIssuedByNational === 'Yes' || Number(existingRow.abIssued || 0) > 0) ? 'Yes' : 'No';
			}
			document.getElementById('impl-reason').value = existingRow.haltReason || '';
			if (existingRow.continuing === 'Yes') document.getElementById('impl-cont-yes').checked = true;
			if (existingRow.continuing === 'No') document.getElementById('impl-cont-no').checked = true;
			const nextSemNum = Number(existingRow.semester || 1) + 1;
			const nextSemEl = document.getElementById('impl-next-sem');
			if (nextSemEl && !Number.isNaN(nextSemNum)) nextSemEl.value = String(nextSemNum);
		} else if (opts && opts.startDate) {
			const implStartEl = document.getElementById('impl-start');
			if (implStartEl) implStartEl.value = String(opts.startDate);
		}

		prevImplStatusBeforeEdit = existingRow ? (existingRow.status || 'Scheduled') : '';
		if (existingRow && opts && opts.forceStatus) {
			const stEl = document.getElementById('impl-status');
			if (stEl) stEl.value = opts.forceStatus;
			if (opts.forceStatus === 'Graduated' && Number(document.getElementById('impl-grad')?.value || 0) === 0) {
				const prefill = Number(existingRow.actualEnrolled || existingRow.targetChildren || 0);
				if (prefill > 0 && document.getElementById('impl-grad')) {
					document.getElementById('impl-grad').value = prefill;
				}
			}
		}

		syncImplDynamicLabels();
		syncImplConditionalFields();
		updateImplStockHint();
		populateDeepHierarchyModalSelects(
			'impl',
			document.getElementById('impl-nation')?.value || defaultNation,
			document.getElementById('impl-program')?.value || defaultProgId,
			existingRow ? (existingRow.zoneId || 0) : 0,
			existingRow ? (existingRow.sourceWorkshopCode || '') : '',
			existingRow ? (existingRow.curriculumLevelId || 0) : 0
		);
		const implModalEl = document.getElementById('eemtsImplModal');
		if (implModalEl) implModalEl.dataset.dirty = '';
		window.bootstrap?.Modal.getOrCreateInstance(implModalEl)?.show();
		if (opts && opts.forceStatus === 'Graduated') {
			setTimeout(() => {
				const gInp = document.getElementById('impl-grad');
				if (gInp) { gInp.focus(); gInp.select(); }
			}, 250);
		}
	}

	function syncImplDynamicLabels() {
		const prog = findProgram(document.getElementById('impl-program')?.value);
		const cfg = (prog && prog.data_collection_config) || {};
		const isHfk = isHfkProgramObj(prog);
		const labels = getCategoryLabelsFn(prog ? prog.category : 'adult');
		const pName = cfg.primary_material_name || "Teacher's Book (TB)";
		const sName = cfg.secondary_material_name || '';
		const isSingleBookImpl = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !sName);
		const activeBookName = isSingleBookImpl ? pName : sName;

		document.getElementById('impl-lbl-target').textContent = `${labels.target_label} *`;
		document.getElementById('impl-lbl-enrolled').textContent = labels.enrolled_label;
		document.getElementById('impl-lbl-grad').textContent = labels.graduated_label;
		if (currentImplExistingStories === 0) populateInlineStorySelects('impl', prog ? prog.category : 'adult');

		const flagCol = document.getElementById('impl-nat-issued-flag-col');
		const issCol = document.getElementById('impl-ab-issued-col');
		const usdCol = document.getElementById('impl-ab-used-col');
		const natFlagEl = document.getElementById('impl-nat-issued-flag');

		if (isHfk) {
			if (flagCol) flagCol.style.display = 'none';
			if (issCol) issCol.style.display = '';
			if (usdCol) usdCol.style.display = '';
			document.getElementById('impl-lbl-ab-issued').textContent = 'ABs Issued';
			document.getElementById('impl-lbl-ab-used').textContent = 'ABs Used';
		} else {
			if (flagCol) flagCol.style.display = '';
			if (usdCol) usdCol.style.display = 'none';
			const isYes = natFlagEl && natFlagEl.value === 'Yes';
			if (issCol) issCol.style.display = isYes ? '' : 'none';
			document.getElementById('impl-lbl-ab-issued').textContent = `${activeBookName} Issued by National`;
		}
	}

	function updateImplStockHint() {
		const hintEl = document.getElementById('impl-stock-check-hint');
		if (!hintEl) return;
		const progId = Number(document.getElementById('impl-program')?.value || 0);
		const issued = Number(document.getElementById('impl-ab-issued')?.value || 0);
		const inv = getInventoryFn() || {};
		const row = (inv.byProgram || []).find((r) => Number(r.programId) === progId);
		if (!row) {
			hintEl.style.display = 'none';
			return;
		}
		const prog = findProgram(progId);
		const cfg = (prog && prog.data_collection_config) || {};
		const isSingle = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !row.secondaryMaterialName);
		const avail = Number(isSingle ? (row.currPrimary || 0) : (row.currSecondary || 0));
		const matName = window.EEMTS_UI.escapeHtml(isSingle ? (row.primaryMaterialName || 'Primary Material') : (row.secondaryMaterialName || 'Secondary Material'));
		hintEl.style.display = 'block';
		if (issued > avail && avail >= 0) {
			hintEl.innerHTML = `<div class="small fw-semibold text-danger">Warning: Manually entered issued quantity (${issued.toLocaleString()}) exceeds available national stock (${avail.toLocaleString()} ${matName}).</div>`;
		} else {
			hintEl.innerHTML = `<div class="small text-muted">Available national stock: <strong class="eemts-tabular">${avail.toLocaleString()}</strong> ${matName}</div>`;
		}
	}

	function syncImplConditionalFields() {
		const st = document.getElementById('impl-status')?.value || 'Scheduled';
		const isGrad = st === 'Graduated';
		const isHalted = st === 'Halted';
		const contYes = document.getElementById('impl-cont-yes')?.checked;
		const contNo = document.getElementById('impl-cont-no')?.checked;

		document.getElementById('impl-grad-box').style.display = isGrad ? 'block' : 'none';
		document.getElementById('impl-story-gate-box').style.display = isGrad ? 'block' : 'none';
		const alreadyBox = document.getElementById('impl-next-sem-already-box');
		const alreadyTxt = document.getElementById('impl-next-sem-already-text');
		const nextBox = document.getElementById('impl-next-sem-box');
		if (isGrad && contYes && currentImplNextSemCode) {
			if (alreadyBox) alreadyBox.style.display = 'block';
			if (alreadyTxt) alreadyTxt.textContent = `Next semester already auto-scheduled (${currentImplNextSemCode}). Re-saving will not create a duplicate.`;
			if (nextBox) nextBox.style.display = 'none';
		} else {
			if (alreadyBox) alreadyBox.style.display = 'none';
			if (nextBox) nextBox.style.display = (isGrad && contYes) ? 'flex' : 'none';
		}
		document.getElementById('impl-reason-box').style.display = (isHalted || (isGrad && contNo)) ? 'block' : 'none';
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
	}

	async function submitImplementation() {
		const form = document.getElementById('eemtsImplForm');
		if (!form.checkValidity()) {
			form.reportValidity();
			return;
		}
		const startDate = document.getElementById('impl-start').value;
		const distDate = document.getElementById('impl-grad-date').value;
		if (startDate && distDate && distDate < startDate) {
			window.EEMTS_UI.toast('Graduation Date cannot be earlier than Start Date.', 'danger');
			return;
		}

		const status = document.getElementById('impl-status').value;
		const contYes = document.getElementById('impl-cont-yes').checked;
		const contNo = document.getElementById('impl-cont-no').checked;
		const continuing = contYes ? 'Yes' : (contNo ? 'No' : '');
		const reason = document.getElementById('impl-reason').value.trim();

		if (status === 'Graduated' && !continuing) {
			window.EEMTS_UI.toast('Please select whether this church is continuing to the next semester (Yes or No).', 'warning');
			return;
		}
		if ((status === 'Halted' || (status === 'Graduated' && contNo)) && !reason) {
			window.EEMTS_UI.toast('Please provide an obstacle or halt reason.', 'warning');
			return;
		}

		const nextSem = document.getElementById('impl-next-sem').value.trim();
		const nextStart = document.getElementById('impl-next-start').value;
		const nextDist = document.getElementById('impl-next-dist')?.value || '';
		if (status === 'Graduated' && contYes && !currentImplNextSemCode) {
			if (!nextSem || !nextStart) {
				window.EEMTS_UI.toast('Please enter the Next Semester number and Next Start Date.', 'warning');
				return;
			}
			if (nextDist && nextDist < nextStart) {
				window.EEMTS_UI.toast('Next Graduation Date cannot be earlier than Next Start Date.', 'danger');
				return;
			}
		}

		const actualEnrolled = Number(document.getElementById('impl-enrolled').value || 0);
		const gradChildren = Number(document.getElementById('impl-grad').value || 0);
		if (status === 'Graduated') {
			const progObj = findProgram(document.getElementById('impl-program')?.value);
			const catLabels = getCategoryLabelsFn(progObj ? progObj.category : 'adult');
			const termLbl = (catLabels.participant_term || 'Participants').toLowerCase();
			if (gradChildren === 0 && !(await window.EEMTS_UI.confirmDialog('Verify Graduated Count', `You are marking this implementation Graduated with 0 graduated ${termLbl}. Continue saving?`, 'Yes, Save'))) {
				return;
			}
			if (actualEnrolled > 0 && gradChildren > actualEnrolled && !(await window.EEMTS_UI.confirmDialog('Verify Graduation vs. Enrollment', `Graduated (${gradChildren}) is greater than Actual Enrolled (${actualEnrolled}). Confirm this figure is accurate?`, 'Yes, Confirm'))) {
				return;
			}
			if (gradChildren > 0 && prevImplStatusBeforeEdit !== 'Graduated') {
				if (!(await window.EEMTS_UI.confirmDialog('Confirm Graduation Count', `Please confirm that ${gradChildren.toLocaleString()} ${termLbl} graduated from this class before marking it Graduated.`, 'Confirm & Save'))) {
					return;
				}
			}
		}

		const btn = document.getElementById('impl-submit-btn');
		btn.disabled = true;
		btn.textContent = 'Validating & Saving...';
		try {
			let storiesPayload = [];
			if (status === 'Graduated') {
				storiesPayload = await validateAndCollectInlineStory('impl', currentImplExistingStories, 'Graduation');
				if (storiesPayload === null) {
					btn.disabled = false;
					btn.textContent = 'Save Implementation';
					return;
				}
			}

			const progId = Number(document.getElementById('impl-program').value);
			const res = await apiFetchFn('/implementations', {
				method: 'POST',
				body: JSON.stringify({
					mode: document.getElementById('impl-mode').value,
					code: document.getElementById('impl-code').value,
					programId: progId,
					nation: document.getElementById('impl-nation').value,
					zoneId: Number(document.getElementById('impl-zone')?.value || 0),
					sourceWorkshopCode: document.getElementById('impl-source-ws')?.value || '',
					curriculumLevelId: Number(document.getElementById('impl-curriculum-level')?.value || 0),
					church: document.getElementById('impl-church').value.trim(),
					location: document.getElementById('impl-location').value.trim(),
					coordName: document.getElementById('impl-coord-name').value.trim(),
					coordPhone: document.getElementById('impl-coord-phone').value.trim(),
					coordEmail: document.getElementById('impl-coord-email').value.trim(),
					semester: document.getElementById('impl-semester').value.trim(),
					language: document.getElementById('impl-language').value.trim(),
					startDate,
					distDate,
					status,
					targetChildren: Number(document.getElementById('impl-target').value || 0),
					actualEnrolled,
					gradChildren,
					materialsIssuedByNational: document.getElementById('impl-nat-issued-flag')?.value || 'No',
					abIssued: Number(document.getElementById('impl-ab-issued').value || 0),
					abUsed: Number(document.getElementById('impl-ab-used').value || 0),
					continuing,
					reason,
					nextSemester: nextSem,
					nextStartDate: nextStart,
					nextDistDate: nextDist,
					nextTargetChildren: Number(document.getElementById('impl-next-target').value || 0),
					nextAbIssued: Number(document.getElementById('impl-next-ab').value || 0),
					stories: storiesPayload,
				}),
			});
			clearModalDirtyAndHide('eemtsImplModal');
			if (res && res.queued) {
				window.EEMTS_UI.toast('Saved offline — queued for automatic sync when connection returns.', 'warning');
			} else if (res && res.nextSemesterCode && !currentImplNextSemCode && status === 'Graduated' && contYes) {
				window.EEMTS_UI.toast(`Implementation saved & next semester auto-scheduled (${res.nextSemesterCode})!`, 'success');
			} else {
				window.EEMTS_UI.toast(status === 'Graduated' ? 'Implementation & story saved successfully!' : 'Implementation saved successfully.', 'success');
			}
			await onSavedFn({ type: 'implementation', status, code: res?.code || '', programId: progId });
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Error saving implementation.', 'danger');
		} finally {
			btn.disabled = false;
			btn.textContent = 'Save Implementation';
		}
	}

	function openRestockModal(defaultProgId = 0, defaultNation = '') {
		if (openInReact('openRestock', [defaultProgId, defaultNation])) return;
		const ctx = getContextFn() || {};
		if (!ctx.canRequestHfkRestock && !ctx.isAdmin) {
			window.EEMTS_UI.toast('Only National Directors or Fieldworkers can request Hope for Kids material restocks.', 'warning');
			return;
		}
		const nations = (!ctx.isAdmin && Array.isArray(ctx.ndNations) && ctx.ndNations.length)
			? ctx.ndNations
			: getEditableNationsFn();
		if (!nations.length) {
			window.EEMTS_UI.toast('You need nation-level access to request Hope for Kids restocks.', 'warning');
			return;
		}
		const hfkProgs = getProgramsFn().filter((p) => String(p.code_prefix || '').toUpperCase() === 'HFK' || String(p.name || '').toLowerCase().includes('hope for kids'));
		if (!hfkProgs.length) {
			window.EEMTS_UI.toast('Only Hope for Kids can be restocked outside the national level, and it is not currently active in your scope.', 'warning');
			return;
		}
		document.getElementById('eemtsRestockForm')?.reset();
		window.EEMTS_UI.setLanguageSelectValue(document.getElementById('rs-language'), 'English (US)');
		const progEl = document.getElementById('rs-program');
		const natEl = document.getElementById('rs-nation');
		if (progEl) {
			progEl.innerHTML = hfkProgs.map((p) => `<option value="${Number(p.id)}">${window.EEMTS_UI.escapeHtml(p.name)}</option>`).join('');
		}
		if (natEl) {
			natEl.innerHTML = nations.map((n) => `<option value="${window.EEMTS_UI.escapeHtml(n)}">${window.EEMTS_UI.escapeHtml(window.EEMTS_UI.nationWithFlag(n))}</option>`).join('');
			if (defaultNation && nations.includes(defaultNation)) natEl.value = defaultNation;
		}
		syncRestockMaterialLabels();
		window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsRestockModal'))?.show();
	}

	function syncRestockMaterialLabels() {
		const prog = findProgram(document.getElementById('rs-program')?.value);
		const cfg = (prog && prog.data_collection_config) || {};
		const sel = document.getElementById('rs-mat-type');
		if (!sel) return;
		const isSingle = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !cfg.secondary_material_name);
		sel.options[0].text = cfg.primary_material_name || "Teacher's Book (TB)";
		if (sel.options[1]) {
			sel.options[1].text = cfg.secondary_material_name || 'Activity Book (AB)';
			sel.options[1].style.display = isSingle ? 'none' : '';
			if (isSingle) sel.value = 'TB';
		}
	}

	async function submitRestock() {
		const form = document.getElementById('eemtsRestockForm');
		if (!form.checkValidity()) {
			form.reportValidity();
			return;
		}
		const btn = document.getElementById('rs-submit-btn');
		btn.disabled = true;
		btn.textContent = 'Submitting...';
		try {
			const res = await apiFetchFn('/inventory/restock', {
				method: 'POST',
				body: JSON.stringify({
					nation: document.getElementById('rs-nation').value,
					programId: Number(document.getElementById('rs-program').value),
					materialType: document.getElementById('rs-mat-type').value,
					language: document.getElementById('rs-language').value.trim(),
					quantity: Number(document.getElementById('rs-qty').value || 0),
					notes: document.getElementById('rs-notes').value.trim(),
				}),
			});
			clearModalDirtyAndHide('eemtsRestockModal');
			window.EEMTS_UI.toast(res?.message || 'Hope for Kids restock request submitted.', 'success');
			await onSavedFn();
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Failed to submit Hope for Kids restock request.', 'danger');
		} finally {
			btn.disabled = false;
			btn.textContent = 'Submit HFK Restock Request';
		}
	}

	function openAddBooksModal(defaultProgId = 0, defaultNation = '') {
		if (openInReact('openAddBooks', [defaultProgId, defaultNation])) return;
		const ctx = getContextFn() || {};
		if (!ctx.canRequestBooks && !ctx.isAdmin) {
			window.EEMTS_UI.toast('You do not have permission to add books to inventory.', 'warning');
			return;
		}
		const nations = (!ctx.isAdmin && Array.isArray(ctx.ndNations) && ctx.ndNations.length)
			? ctx.ndNations
			: getEditableNationsFn();
		if (!nations.length) {
			window.EEMTS_UI.toast('No editable nation found in your scope.', 'warning');
			return;
		}
		document.getElementById('eemtsAddBooksForm')?.reset();
		window.EEMTS_UI.setLanguageSelectValue(document.getElementById('ab-language'), 'English (US)');
		fillProgramAndNationSelects(
			document.getElementById('ab-program'),
			document.getElementById('ab-nation'),
			defaultProgId,
			defaultNation
		);
		const natEl = document.getElementById('ab-nation');
		if (natEl) {
			natEl.innerHTML = nations.map((n) => `<option value="${window.EEMTS_UI.escapeHtml(n)}">${window.EEMTS_UI.escapeHtml(window.EEMTS_UI.nationWithFlag(n))}</option>`).join('');
			if (defaultNation && nations.includes(defaultNation)) natEl.value = defaultNation;
		}

		const isDirectNd = Boolean(ctx.isAdmin || (Array.isArray(ctx.ndNations) && ctx.ndNations.length));
		const noticeEl = document.getElementById('add-books-role-notice');
		const subBtn = document.getElementById('ab-submit-btn');
		if (noticeEl) {
			noticeEl.innerHTML = isDirectNd
				? '<strong>National Director Direct Stock Entry:</strong> Books added here are credited immediately to your nation’s inventory.'
				: '<strong>Fieldworker Approval Workflow:</strong> Your book addition request will be sent to your <strong>National Director</strong> for approval before inventory increases.';
		}
		if (subBtn) {
			subBtn.textContent = isDirectNd ? 'Add Books to Inventory' : 'Submit for ND Approval';
		}

		syncAddBooksMaterialLabels();
		window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsAddBooksModal'))?.show();
	}

	function syncAddBooksMaterialLabels() {
		const prog = findProgram(document.getElementById('ab-program')?.value);
		const cfg = (prog && prog.data_collection_config) || {};
		const sel = document.getElementById('ab-mat-type');
		if (!sel) return;
		sel.options[0].text = cfg.primary_material_name || "Teacher's Book (TB)";
		const isSingleAb = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !cfg.secondary_material_name);
		if (sel.options[1]) { sel.options[1].text = cfg.secondary_material_name || 'Activity Book (AB)'; sel.options[1].style.display = isSingleAb ? 'none' : ''; if (isSingleAb) sel.value = 'TB'; }
	}

	async function submitAddBooks() {
		const form = document.getElementById('eemtsAddBooksForm');
		if (!form.checkValidity()) {
			form.reportValidity();
			return;
		}
		const btn = document.getElementById('ab-submit-btn');
		const origTxt = btn.textContent;
		btn.disabled = true;
		btn.textContent = 'Saving...';
		try {
			const res = await apiFetchFn('/inventory/add-books', {
				method: 'POST',
				body: JSON.stringify({
					nation: document.getElementById('ab-nation').value,
					programId: Number(document.getElementById('ab-program').value),
					materialType: document.getElementById('ab-mat-type').value,
					language: document.getElementById('ab-language').value.trim(),
					quantity: Number(document.getElementById('ab-qty').value || 0),
					notes: document.getElementById('ab-notes').value.trim(),
				}),
			});
			clearModalDirtyAndHide('eemtsAddBooksModal');
			window.EEMTS_UI.toast(res?.message || 'Books processed.', 'success');
			await onSavedFn();
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Failed to add books.', 'danger');
		} finally {
			btn.disabled = false;
			btn.textContent = origTxt;
		}
	}

	const HFK_GUIDANCE_TEMPLATES = {
		'Continental Hub Shipment & Waybill':
			'1. Continental Hope for Kids office has approved shipment of your requested materials.\n2. Confirm the receiving customs / national office consignee contact and delivery address.\n3. Upon arrival, verify carton quantities and click "Confirm Delivered" in EEMTS to credit your national inventory.',
		'Local Print Authorization & Print Files':
			'1. Local printing for this Hope for Kids batch is authorized under Continental HFK oversight.\n2. Download the approved print-ready PDF files from the Continental HFK resource folder and obtain two local printer quotes.\n3. Once printed and delivered to your national store, log the final batch quantity and confirm receipt in EEMTS.',
		'Regional Hub Pickup / Cross-Border Transfer':
			'1. Materials have been allocated from the nearest Regional Hope for Kids Hub.\n2. Coordinate pickup/courier transfer with the Regional Coordinator using the reference code above.\n3. Confirm physical receipt in EEMTS so stock balances update accurately.',
		'Budget / Quantity Clarification Required':
			'1. Please share your scheduled Hope for Kids teacher training dates and confirmed church enrollment numbers.\n2. Reply to the Continental Hope for Kids Project Manager so final dispatch quantities can be released.',
	};

	function insertHfkGuidancePreset() {
		const pathSel = document.getElementById('hfk-guid-pathway');
		const stepsEl = document.getElementById('hfk-guid-steps');
		if (!pathSel || !stepsEl) return;
		const tpl = HFK_GUIDANCE_TEMPLATES[pathSel.value] || '';
		if (tpl) stepsEl.value = tpl;
	}

	function openHfkGuidanceModal(reqRow) {
		if (!reqRow) return;
		if (openInReact('openHfkGuidance', [reqRow])) return;
		const esc = window.EEMTS_UI.escapeHtml;
		document.getElementById('eemtsHfkGuidanceForm')?.reset();
		document.getElementById('hfk-guid-code').value = reqRow.req_code;
		const sumEl = document.getElementById('hfk-guid-summary');
		if (sumEl) {
			sumEl.innerHTML = `
				<div class="d-flex justify-content-between flex-wrap gap-2 mb-1">
					<strong>${esc(reqRow.req_code)} &bull; ${esc(window.EEMTS_UI.nationWithFlag(reqRow.nation_name || ''))}</strong>
					<span class="badge bg-secondary">${esc(reqRow.status)}</span>
				</div>
				<div class="text-muted">Requested <strong>${Number(reqRow.quantity).toLocaleString()} ${esc(reqRow.material_type)} (${esc(reqRow.language)})</strong> by ${esc(reqRow.requester_name || '')}</div>
				${reqRow.notes ? `<div class="mt-1 text-dark"><em>Note: ${esc(reqRow.notes)}</em></div>` : ''}
			`;
		}
		insertHfkGuidancePreset();
		window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsHfkGuidanceModal'))?.show();
	}

	async function submitHfkGuidance() {
		const form = document.getElementById('eemtsHfkGuidanceForm');
		if (!form.checkValidity()) {
			form.reportValidity();
			return;
		}
		const btn = document.getElementById('hfk-guid-submit-btn');
		btn.disabled = true;
		btn.textContent = 'Sending Guidance...';
		try {
			const res = await apiFetchFn('/inventory/restock/process', {
				method: 'POST',
				body: JSON.stringify({
					reqCode: document.getElementById('hfk-guid-code').value,
					action: document.getElementById('hfk-guid-action').value,
					pathway: document.getElementById('hfk-guid-pathway').value,
					deliveryWindow: document.getElementById('hfk-guid-window').value.trim(),
					trackingInfo: document.getElementById('hfk-guid-tracking').value.trim(),
					nextSteps: document.getElementById('hfk-guid-steps').value.trim(),
				}),
			});
			clearModalDirtyAndHide('eemtsHfkGuidanceModal');
			window.EEMTS_UI.toast(res?.message || 'Decision & next-steps guidance sent.', 'success');
			await onSavedFn();
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Failed to save guidance.', 'danger');
		} finally {
			btn.disabled = false;
			btn.textContent = 'Save Decision & Send Next Steps';
		}
	}

	return { init, openWorkshopModal, openImplementationModal, openRestockModal, openAddBooksModal, openHfkGuidanceModal, notifySaved };
})();
