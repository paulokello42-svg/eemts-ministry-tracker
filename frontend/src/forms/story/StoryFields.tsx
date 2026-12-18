/**
 * The inline first-story section of a record form (EE Story Studio gate), React version of the
 * #<prefix>-story-gate-box markup and wireInlineStoryHelpers() in modals.js. Archetypes, subject
 * roles, the vitality check and voice dictation come from window.EEMTS_Stories.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { tr, useLocaleVersion } from '../../i18n';
import { MIN_STORY_WORDS, countWords, weaveBeats, type ConsentChoice, type StoryDraft, type StoryErrors } from './model';

const FALLBACK_ARCH: EemtsStoryArchetype = { key: '', title: 'Story', beats: [] };

export function storyArchetype(recordType: string, key: string): EemtsStoryArchetype {
	return window.EEMTS_Stories?.findArchetype(recordType, key) ?? FALLBACK_ARCH;
}

/** The archetype and subject role a new story starts on. */
export function defaultStoryPicks(recordType: string, category: string): { type: string; role: string } {
	const s = window.EEMTS_Stories;
	return { type: s?.getArchetypes(recordType)[0]?.key ?? '', role: s?.getSubjectRoles(category, recordType)[0]?.key ?? '' };
}

const CONSENTS: Array<{ value: Exclude<ConsentChoice, ''>; strong: string; rest: string }> = [
	{ value: 'yes', strong: 'Yes', rest: ' — Permission granted' },
	{ value: 'no', strong: 'No', rest: ' — Private / internal only' },
	{ value: 'context', strong: 'Conditional', rest: ' — Add context' },
];

function PhotoThumbs({ files }: { files: File[] }) {
	const [urls, setUrls] = useState<string[]>([]);
	useEffect(() => {
		if (typeof URL.createObjectURL !== 'function') return undefined;
		const next = files.slice(0, 6).map((f) => URL.createObjectURL(f));
		setUrls(next);
		return () => next.forEach((u) => URL.revokeObjectURL(u));
	}, [files]);
	if (!urls.length) return null;
	return (
		<div className="tw-flex tw-flex-wrap tw-gap-1 tw-mt-1">
			{urls.map((u, i) => (
				<img key={u} src={u} alt={`Photo ${i + 1}`} className="eemts-rx-story-thumb" />
			))}
		</div>
	);
}

function FieldError({ id, msg }: { id: string; msg?: string }) {
	return msg ? (
		<div id={id} className="eemts-ui-field-error">
			{msg}
		</div>
	) : null;
}

export function StoryFields({
	recordType,
	category,
	existingCount,
	existingImageCount = 0,
	draft,
	onChange,
	errors,
	disabled,
}: {
	recordType: 'workshop' | 'implementation' | 'standalone';
	category: string;
	existingCount: number;
	existingImageCount?: number;
	draft: StoryDraft;
	onChange: (next: StoryDraft) => void;
	errors: StoryErrors;
	disabled?: boolean;
}) {
	useLocaleVersion();
	const uid = useId();
	const [showExample, setShowExample] = useState(false);
	const micRef = useRef<HTMLButtonElement>(null);
	const latest = useRef(draft);
	latest.current = draft;
	const stories = window.EEMTS_Stories;
	const archType = recordType === 'standalone' ? 'workshop' : recordType;
	const archetypes = stories?.getArchetypes(archType) ?? [];
	const roles = stories?.getSubjectRoles(category, archType) ?? [];
	const arch = storyArchetype(archType, draft.type);
	const words = countWords(draft.caption);
	const set = (patch: Partial<StoryDraft>) => onChange({ ...latest.current, ...patch });

	const vitality = useMemo(() => {
		if (!stories) return null;
		const chain = arch.beats.filter((b) => b.key.startsWith('gen')).map((b) => String(draft.beats[b.key] ?? '').trim());
		return stories.evaluateVitality({
			caption: draft.caption.trim(),
			quote: draft.quote.trim(),
			beats: arch.isMultiplication ? { chain } : draft.beats,
			isMult: Boolean(arch.isMultiplication),
			minWords: MIN_STORY_WORDS,
		});
	}, [stories, arch, draft.caption, draft.quote, draft.beats]);

	if (recordType !== 'standalone' && existingCount > 0) {
		return (
			<div className="eemts-ui-alert eemts-ui-alert-success tw-py-2 tw-px-4 eemts-ui-small tw-mb-0">
				<Icon name="check" className="eemts-icon-xs tw-me-1" />
				{`${tr('Story already submitted')} (${existingCount} ${tr('story/stories on file')}). ${tr('Use the Stories button on the table to review or add Story 02+ in EE Story Studio.')}`}
			</div>
		);
	}

	const dictate = () => {
		// A stand-in for the textarea: dictation appends to .value then fires an input event.
		const target = {
			get value() {
				return latest.current.caption;
			},
			set value(v: string) {
				set({ caption: v });
			},
			dispatchEvent: () => true,
		};
		stories?.startVoiceDictation(target, micRef.current);
	};

	const weave = () => {
		const text = weaveBeats(arch, draft.beats);
		if (!text) {
			window.EEMTS_UI?.toast(tr('Enter answers in at least one guided beat first.'), 'warning');
			return;
		}
		set({ caption: text });
	};

	const chain = arch.isMultiplication ? arch.beats.filter((b) => b.key.startsWith('gen')).map((b) => String(draft.beats[b.key] ?? '').trim()) : [];

	return (
		<fieldset className="eemts-rx-story" disabled={disabled}>
			<div className="eemts-studio-authentic-banner tw-mb-2 tw-py-2 tw-px-4">
				<span className="eemts-ui-small">
					{tr('Write in')} <strong>{tr('your own voice')}</strong> — {tr('share honestly what happened in the field')} ({tr('min.')} {MIN_STORY_WORDS} {tr('words + at least 1 photo')}).
				</span>
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-2">
				<div className="tw-col-span-12 md:tw-col-span-7">
					<label className="eemts-ui-label tw-mb-1" htmlFor={`${uid}-type`}>
						{tr('Story Archetype')} <span className="eemts-rx-danger-text">*</span>
					</label>
					<select id={`${uid}-type`} className="eemts-ui-control eemts-ui-select eemts-studio-select" value={draft.type} onChange={(e) => set({ type: e.target.value, beats: {} })}>
						{archetypes.map((a) => (
							<option key={a.key} value={a.key}>
								{tr(a.title)}
							</option>
						))}
					</select>
				</div>
				<div className="tw-col-span-12 md:tw-col-span-5">
					<label className="eemts-ui-label tw-mb-1" htmlFor={`${uid}-role`}>
						{tr('Main Subject')}
					</label>
					<select id={`${uid}-role`} className="eemts-ui-control eemts-ui-select eemts-studio-select" value={draft.role} onChange={(e) => set({ role: e.target.value })}>
						{roles.map((r) => (
							<option key={r.key} value={r.key}>
								{tr(r.label)}
							</option>
						))}
					</select>
				</div>
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-2">
				<div className="tw-col-span-12 md:tw-col-span-6">
					<label className="eemts-ui-label tw-mb-1" htmlFor={`${uid}-title`}>
						{tr('Story Headline')} <span className="tw-text-eemts-muted-text tw-font-normal">({tr('Optional')})</span>
					</label>
					<input id={`${uid}-title`} type="text" className="eemts-ui-control eemts-studio-input" placeholder={tr('Short memorable headline...')} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
				</div>
				<div className="tw-col-span-12 md:tw-col-span-6">
					<label className="eemts-ui-label tw-mb-1" htmlFor={`${uid}-quote`}>
						{tr('Direct Pull-Quote')} <span className="tw-text-eemts-muted-text tw-font-normal">({tr('Optional')})</span>
					</label>
					<input id={`${uid}-quote`} type="text" className="eemts-ui-control eemts-studio-input" placeholder={tr('Exact memorable sentence spoken...')} value={draft.quote} onChange={(e) => set({ quote: e.target.value })} />
				</div>
			</div>
			{arch.beats.length ? (
				<div className="tw-p-4 eemts-tan-callout tw-mb-2">
					<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-1 tw-mb-2">
						<span className="eemts-ui-small tw-font-semibold eemts-text-blue">
							{arch.isMultiplication ? tr('Step 1: 2 Timothy 2:2 Spiritual Multiplication Chain (Gen 1 → Gen 4)') : `${tr('Step 1: Guided Beats')} — ${tr(arch.title)}`}
						</span>
						<div className="tw-flex tw-items-center tw-gap-1">
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-py-0 tw-px-2" aria-expanded={showExample} onClick={() => setShowExample((v) => !v)}>
								{tr('See Vivid Example')}
							</button>
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-py-0 tw-px-2" onClick={weave}>
								{tr('Weave into Story')}
							</button>
						</div>
					</div>
					{showExample ? (
						<div className="eemts-example-drawer tw-mb-2">
							<div className="eemts-ui-small tw-font-semibold eemts-text-blue tw-mb-2">{tr('How to bring this story to life')}:</div>
							<div className="eemts-ex-dry tw-mb-2">
								<span className="eemts-coach-badge-avoid">{tr('DRY REPORT')}</span> <span>{arch.dryExample}</span>
							</div>
							<div className="eemts-ex-vivid">
								<span className="eemts-coach-badge-do">{tr('LIVING STORY')}</span> <span>{arch.vividExample}</span>
							</div>
						</div>
					) : null}
					<div className="tw-grid tw-grid-cols-12 tw-gap-2">
						{arch.beats.map((b) => (
							<div key={b.key} className="tw-col-span-12">
								<div className={`eemts-beat-card${arch.isMultiplication ? ' is-mult-beat' : ''}`}>
									<label className="eemts-ui-label tw-text-eemts-text tw-mb-1 tw-block" htmlFor={`${uid}-beat-${b.key}`}>
										{b.label}
									</label>
									<textarea
										id={`${uid}-beat-${b.key}`}
										className="eemts-ui-control eemts-beat-textarea"
										rows={3}
										placeholder={b.placeholder}
										value={draft.beats[b.key] ?? ''}
										onChange={(e) => set({ beats: { ...latest.current.beats, [b.key]: e.target.value } })}
									/>
								</div>
							</div>
						))}
					</div>
				</div>
			) : null}
			<div className="tw-mb-2">
				<div className="tw-flex tw-justify-between tw-items-center tw-mb-1">
					<label className="eemts-ui-label tw-mb-0" htmlFor={`${uid}-caption`}>
						{tr('Authentic Written Story')} ({tr('min.')} {MIN_STORY_WORDS} {tr('words')}) <span className="eemts-rx-danger-text">*</span>
					</label>
					<div className="tw-flex tw-items-center tw-gap-2">
						<span className={words >= MIN_STORY_WORDS ? 'eemts-badge-green' : 'eemts-badge-gold'}>
							{words} / {MIN_STORY_WORDS} {tr('words')}
						</span>
						<button type="button" ref={micRef} className="eemts-mic-btn" title={tr('Speak your story')} aria-label={tr('Speak your story')} onClick={dictate}>
							<Icon name="mic" />
						</button>
					</div>
				</div>
				<textarea
					id={`${uid}-caption`}
					className="eemts-ui-control"
					rows={3}
					placeholder={tr('Tell us in your own words what God did...')}
					value={draft.caption}
					aria-invalid={Boolean(errors.caption)}
					aria-describedby={errors.caption ? `${uid}-caption-err` : undefined}
					onChange={(e) => set({ caption: e.target.value })}
				/>
				<FieldError id={`${uid}-caption-err`} msg={errors.caption} />
				{chain.some(Boolean) ? (
					<ol className="eemts-rx-chain tw-mt-2" aria-label={tr('Multiplication chain')}>
						{chain.map((c, i) => (
							<li key={i} className={c ? 'is-filled' : ''}>
								<span className="eemts-soft-badge">Gen {i + 1}</span> <span>{c || '—'}</span>
							</li>
						))}
					</ol>
				) : null}
				{vitality ? (
					<div className="eemts-vitality-grid tw-mt-2">
						<span className={`eemts-vpill${vitality.hasHuman ? ' is-lit' : ''}`}>{tr('Human Focus')}</span>
						<span className={`eemts-vpill${vitality.hasArc ? ' is-lit' : ''}`}>{tr('Before → After')}</span>
						<span className={`eemts-vpill${vitality.hasDetail ? ' is-lit' : ''}`}>{tr('Field Depth')}</span>
						<span className={`eemts-vpill${vitality.hasVoice ? ' is-lit' : ''}`}>{tr('Authentic Voice')}</span>
					</div>
				) : null}
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-2">
				<div className="tw-col-span-12 md:tw-col-span-6">
					<label className="eemts-ui-label" htmlFor={`${uid}-photos`}>
						{tr('Step 2: Photos / Pictures')}{' '}
						{existingImageCount > 0 ? (
							<span className="eemts-badge-green-soft">{existingImageCount} {tr('saved')}</span>
						) : (
							<span className="eemts-rx-danger-text">*</span>
						)}
					</label>
					<input
						id={`${uid}-photos`}
						type="file"
						multiple
						accept="image/jpeg,image/png,image/webp,image/gif"
						className="eemts-ui-control eemts-ui-control-sm"
						aria-invalid={Boolean(errors.photos)}
						aria-describedby={errors.photos ? `${uid}-photos-err` : undefined}
						onChange={(e) => set({ photos: Array.from(e.target.files ?? []) })}
					/>
					<div className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1">
						{existingImageCount > 0
							? `${existingImageCount} ${tr('photo(s) already on file. Upload more to add photos, or leave empty to keep existing.')}`
							: tr('At least 1 photo is required (auto-compressed for low-bandwidth connections).')}
					</div>
					<FieldError id={`${uid}-photos-err`} msg={errors.photos} />
					<PhotoThumbs files={draft.photos} />
				</div>
				<div className="tw-col-span-12 md:tw-col-span-6">
					<label className="eemts-ui-label" htmlFor={`${uid}-videos`}>
						{tr('Step 3: Video Upload')} <span className="eemts-badge-gray">{tr('Optional')}</span>
					</label>
					<input
						id={`${uid}-videos`}
						type="file"
						multiple
						accept="video/mp4,video/quicktime,video/webm"
						className="eemts-ui-control eemts-ui-control-sm"
						aria-invalid={Boolean(errors.media)}
						aria-describedby={errors.media ? `${uid}-media-err` : undefined}
						onChange={(e) => set({ videos: Array.from(e.target.files ?? []) })}
					/>
					<div className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1">
						{draft.videos.length ? `${draft.videos.length} ${tr('video(s) selected')} (${(draft.videos.reduce((s, f) => s + (f.size || 0), 0) / (1024 * 1024)).toFixed(2)} MB)` : tr('Separate optional video field (max 40MB total)')}
					</div>
					<FieldError id={`${uid}-media-err`} msg={errors.media} />
				</div>
			</div>
			<div
				className="eemts-consent-box tw-p-2 tw-mt-2"
				role="radiogroup"
				aria-labelledby={`${uid}-consent-h`}
				aria-describedby={errors.consent ? `${uid}-consent-err` : undefined}
				aria-invalid={Boolean(errors.consent)}
			>
				<div id={`${uid}-consent-h`} className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-1">
					{tr('Photo, Video & Name Permission / Child Safeguarding')} <span className="eemts-rx-danger-text">*</span>
				</div>
				<div className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2">{tr('Is there permission to share the photo/video and/or name of the person(s) featured (including parent/guardian consent if a child is pictured)?')}</div>
				<div className="tw-flex tw-flex-wrap tw-gap-2">
					{CONSENTS.map((c) => (
						<label key={c.value} className="eemts-inline-consent-pill">
							<input type="radio" name={`${uid}-consent`} value={c.value} className="eemts-ui-radio" checked={draft.consent === c.value} aria-invalid={Boolean(errors.consent)} onChange={() => set({ consent: c.value })} />{' '}
							<span>
								<strong>{tr(c.strong)}</strong>
								{tr(c.rest)}
							</span>
						</label>
					))}
				</div>
				<FieldError id={`${uid}-consent-err`} msg={errors.consent} />
				{draft.consent === 'context' ? (
					<div className="tw-mt-2">
						<textarea
							id={`${uid}-consent-notes`}
							className="eemts-ui-control eemts-studio-input"
							rows={2}
							aria-label={tr('Permission context')}
							aria-invalid={Boolean(errors.consentNotes)}
							aria-describedby={errors.consentNotes ? `${uid}-notes-err` : undefined}
							placeholder={tr("Provide specific permission context (e.g. 'Photo approved, no names' or 'Internal prayer update only')...")}
							value={draft.consentNotes}
							onChange={(e) => set({ consentNotes: e.target.value })}
						/>
						<FieldError id={`${uid}-notes-err`} msg={errors.consentNotes} />
					</div>
				) : null}
			</div>
		</fieldset>
	);
}
