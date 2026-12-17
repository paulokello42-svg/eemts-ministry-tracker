/**
 * Serves the record forms to the whole portal: registers window.EEMTS_ReactForms, which modals.js
 * calls first (EEMTS_Modals.open*Modal). Mounted once per page, outside any tab pane.
 *
 * If a form throws, its boundary closes that form and tells the user, with a Reload action (there is
 * no legacy modal left to fall back to). The forms stay registered, so the next request opens
 * normally. A form whose code failed to download (a stale cache after an update) reloads the portal
 * once by itself.
 */
import { Component, lazy, StrictMode, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { getLegacy } from '../legacy';
import { maybeAutoRecover, recoverAndReload } from '../ui/Recovery';
import { editableNations } from './common';
import type { GuidanceRequest } from './HfkGuidanceForm';
import type { ImplementationRequest } from './ImplementationForm';
import type { StandaloneStoryRequest } from './StandaloneStoryForm';
import type { StockRequest } from './StockForm';
import type { WorkshopRequest } from './WorkshopForm';
import { stockAccess, type StockContext } from './stock/model';
import type { FormProgram } from './workshop/model';

const WorkshopForm = lazy(() => import('./WorkshopForm').then((m) => ({ default: m.WorkshopForm })));
const ImplementationForm = lazy(() => import('./ImplementationForm').then((m) => ({ default: m.ImplementationForm })));
const StandaloneStoryForm = lazy(() => import('./StandaloneStoryForm').then((m) => ({ default: m.StandaloneStoryForm })));
const StockForm = lazy(() => import('./StockForm').then((m) => ({ default: m.StockForm })));
const HfkGuidanceForm = lazy(() => import('./HfkGuidanceForm').then((m) => ({ default: m.HfkGuidanceForm })));

/**
 * Field workers often lose signal right after signing in, before the service worker has finished caching
 * the lazy chunks. Loading the record forms' code while the portal is idle lets them open offline anyway
 * (the lazy() imports above then resolve from the module cache, with no request).
 */
export function preloadRecordForms(): Promise<unknown> {
	return Promise.allSettled([import('./WorkshopForm'), import('./ImplementationForm')]);
}

const PRELOAD_DELAY_MS = 1500;

type FormRequest =
	| { kind: 'workshop'; seq: number; data: WorkshopRequest }
	| { kind: 'implementation'; seq: number; data: ImplementationRequest }
	| { kind: 'standaloneStory'; seq: number; data: StandaloneStoryRequest }
	| { kind: 'stock'; seq: number; data: StockRequest }
	| { kind: 'guidance'; seq: number; data: GuidanceRequest };

const READ_ONLY = 'Your role has read-only access for the selected jurisdiction.';

export function FormsHost() {
	const [request, setRequest] = useState<FormRequest | null>(null);

	useEffect(() => {
		const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
		const timer = window.setTimeout(() => {
			if (idle) idle(() => void preloadRecordForms(), { timeout: 4000 });
			else void preloadRecordForms();
		}, PRELOAD_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, []);

	useEffect(() => {
		let seq = 0;
		const open = (next: FormRequest): boolean => {
			setRequest(next);
			return true;
		};
		// Record forms need an editable nation.
		const show = (next: FormRequest): boolean => {
			if (!editableNations().length) {
				window.EEMTS_UI?.toast(READ_ONLY, 'warning');
				return true;
			}
			return open(next);
		};
		// Stock forms have their own rules (same checks and messages as modals.js).
		const showStock = (data: StockRequest): boolean => {
			const st = getLegacy().getState();
			const reason = stockAccess(data.kind, st.context as StockContext | null, st.programs as FormProgram[]);
			if (reason) {
				window.EEMTS_UI?.toast(reason, 'warning');
				return true;
			}
			seq += 1;
			return open({ kind: 'stock', seq, data });
		};
		window.EEMTS_ReactForms = {
			openWorkshop(row, defaultProgramId = 0, defaultNation = '', opts = {}) {
				seq += 1;
				return show({ kind: 'workshop', seq, data: { row, programId: defaultProgramId, nation: String(defaultNation || ''), startDate: opts?.startDate } });
			},
			openImplementation(row, defaultProgramId = 0, defaultNation = '', opts = {}) {
				seq += 1;
				return show({ kind: 'implementation', seq, data: { row, programId: defaultProgramId, nation: String(defaultNation || ''), forceStatus: opts?.forceStatus, startDate: opts?.startDate } });
			},
			openRestock(defaultProgramId = 0, defaultNation = '') {
				return showStock({ kind: 'restock', programId: defaultProgramId, nation: String(defaultNation || '') });
			},
			openAddBooks(defaultProgramId = 0, defaultNation = '') {
				return showStock({ kind: 'addBooks', programId: defaultProgramId, nation: String(defaultNation || '') });
			},
			// The server decides who may process a request (Continental HFK manager or admin).
			openHfkGuidance(row) {
				if (!row || typeof row !== 'object') return true;
				seq += 1;
				return open({ kind: 'guidance', seq, data: { row } });
			},
			openStandaloneStory(req = {}) {
				seq += 1;
				return show({ kind: 'standaloneStory', seq, data: req });
			},
		};
		return () => {
			delete window.EEMTS_ReactForms;
		};
	}, []);

	if (!request) return null;
	const close = () => setRequest(null);
	let body: ReactNode;
	switch (request.kind) {
		case 'workshop':
			body = <WorkshopForm key={request.seq} request={request.data} onClose={close} />;
			break;
		case 'implementation':
			body = <ImplementationForm key={request.seq} request={request.data} onClose={close} />;
			break;
		case 'standaloneStory':
			body = <StandaloneStoryForm key={request.seq} request={request.data} onClose={close} />;
			break;
		case 'stock':
			body = <StockForm key={request.seq} request={request.data} onClose={close} />;
			break;
		case 'guidance':
			body = <HfkGuidanceForm key={request.seq} request={request.data} onClose={close} />;
			break;
	}
	return (
		<FormBoundary key={`${request.kind}-${request.seq}`} onFailed={close}>
			<Suspense fallback={null}>{body}</Suspense>
		</FormBoundary>
	);
}

const FORM_FAILED = 'This form could not open. Reload the portal and try again; your saved and queued work is kept.';

/** Tells the user a form failed, with a Reload action, unless the portal is already reloading itself. */
export function reportFormFailure(error: unknown): void {
	if (maybeAutoRecover(error)) return;
	window.EEMTS_UI?.toast(FORM_FAILED, 'danger', 9000, { actionLabel: 'Reload', onAction: recoverAndReload, dedupeKey: 'eemts-form-failed' });
}

/** One per form request: a crash closes that form only, so the next request starts clean. */
class FormBoundary extends Component<{ onFailed: () => void; children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };

	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] record form failed.', error, info.componentStack);
		reportFormFailure(error);
		this.props.onFailed();
	}

	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
	}
}

/** Last line of defence around the host itself. */
class FormsBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };

	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] record forms host failed.', error, info.componentStack);
		reportFormFailure(error);
	}

	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
	}
}

export const FORMS_HOST_ATTR = 'data-eemts-react-forms';

/** Mounts the forms host into its own node at the end of <body>. */
export function mountForms(doc: Document = document): Root {
	let host = doc.querySelector<HTMLElement>(`[${FORMS_HOST_ATTR}]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(FORMS_HOST_ATTR, '');
		doc.body.appendChild(host);
	}
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<FormsBoundary>
				<FormsHost />
			</FormsBoundary>
		</StrictMode>,
	);
	return root;
}
