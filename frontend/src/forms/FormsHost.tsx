/**
 * Serves the record forms to the whole portal: registers window.EEMTS_ReactForms, which modals.js
 * calls first (EEMTS_Modals.open*Modal). Mounted once per page, outside any tab pane.
 *
 * If a form throws, the boundary unregisters the React forms and reopens the same request in the
 * legacy modal, so a bug never blocks data entry.
 */
import { Component, lazy, StrictMode, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { getLegacy } from '../legacy';
import { editableNations } from './common';
import type { GuidanceRequest } from './HfkGuidanceForm';
import type { ImplementationRequest } from './ImplementationForm';
import type { StockRequest } from './StockForm';
import type { WorkshopRequest } from './WorkshopForm';
import { stockAccess, type StockContext } from './stock/model';
import type { FormProgram } from './workshop/model';

const WorkshopForm = lazy(() => import('./WorkshopForm').then((m) => ({ default: m.WorkshopForm })));
const ImplementationForm = lazy(() => import('./ImplementationForm').then((m) => ({ default: m.ImplementationForm })));
const StockForm = lazy(() => import('./StockForm').then((m) => ({ default: m.StockForm })));
const HfkGuidanceForm = lazy(() => import('./HfkGuidanceForm').then((m) => ({ default: m.HfkGuidanceForm })));

type FormRequest =
	| { kind: 'workshop'; seq: number; data: WorkshopRequest }
	| { kind: 'implementation'; seq: number; data: ImplementationRequest }
	| { kind: 'stock'; seq: number; data: StockRequest }
	| { kind: 'guidance'; seq: number; data: GuidanceRequest };

let lastRequest: FormRequest | null = null;

/** The legacy opener for each form, used when the React form fails. */
const LEGACY_OPENERS: Record<FormRequest['kind'], string> = {
	workshop: 'openWorkshopModal',
	implementation: 'openImplementationModal',
	stock: 'openRestockModal',
	guidance: 'openHfkGuidanceModal',
};

const READ_ONLY = 'Your role has read-only access for the selected jurisdiction.';

export function FormsHost() {
	const [request, setRequest] = useState<FormRequest | null>(null);

	useEffect(() => {
		let seq = 0;
		const open = (next: FormRequest): boolean => {
			lastRequest = next;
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
		case 'stock':
			body = <StockForm key={request.seq} request={request.data} onClose={close} />;
			break;
		case 'guidance':
			body = <HfkGuidanceForm key={request.seq} request={request.data} onClose={close} />;
			break;
	}
	return <Suspense fallback={null}>{body}</Suspense>;
}

/** Hands a failed form back to the legacy modal. */
export function fallBackToLegacy(): void {
	delete window.EEMTS_ReactForms;
	const req = lastRequest;
	lastRequest = null;
	if (!req) return;
	const openerName = req.kind === 'stock' && req.data.kind === 'addBooks' ? 'openAddBooksModal' : LEGACY_OPENERS[req.kind];
	const open = window.EEMTS_Modals?.[openerName];
	if (typeof open !== 'function') return;
	if (req.kind === 'stock') {
		(open as (progId: unknown, nation: string) => void)(req.data.programId, req.data.nation);
	} else if (req.kind === 'guidance') {
		(open as (row: unknown) => void)(req.data.row);
	} else if (req.kind === 'implementation') {
		const opts: { forceStatus?: string; startDate?: string } = {};
		if (req.data.forceStatus) opts.forceStatus = req.data.forceStatus;
		if (req.data.startDate) opts.startDate = req.data.startDate;
		(open as (row: unknown, progId: unknown, nation: string, opts: object) => void)(req.data.row, req.data.programId, req.data.nation, opts);
	} else if (req.data.startDate) {
		(open as (row: unknown, progId: unknown, nation: string, opts: object) => void)(req.data.row, req.data.programId, req.data.nation, { startDate: req.data.startDate });
	} else {
		(open as (row: unknown, progId: unknown, nation: string) => void)(req.data.row, req.data.programId, req.data.nation);
	}
}

class FormsBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };

	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] record form failed; using the legacy form instead.', error, info.componentStack);
		fallBackToLegacy();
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
