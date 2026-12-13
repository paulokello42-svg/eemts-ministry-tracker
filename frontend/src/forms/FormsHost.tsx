/**
 * Serves the record forms to the whole portal: registers window.EEMTS_ReactForms, which modals.js
 * calls first (EEMTS_Modals.open*Modal). Mounted once per page, outside any tab pane.
 *
 * If a form throws, the boundary unregisters the React forms and reopens the same request in the
 * legacy modal, so a bug never blocks data entry.
 */
import { Component, StrictMode, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { editableNations } from './common';
import { ImplementationForm, type ImplementationRequest } from './ImplementationForm';
import { WorkshopForm, type WorkshopRequest } from './WorkshopForm';

type FormRequest = { kind: 'workshop'; seq: number; data: WorkshopRequest } | { kind: 'implementation'; seq: number; data: ImplementationRequest };

let lastRequest: FormRequest | null = null;

/** The legacy opener for each form, used when the React form fails. */
const LEGACY_OPENERS: Record<FormRequest['kind'], string> = {
	workshop: 'openWorkshopModal',
	implementation: 'openImplementationModal',
};

const READ_ONLY = 'Your role has read-only access for the selected jurisdiction.';

export function FormsHost() {
	const [request, setRequest] = useState<FormRequest | null>(null);

	useEffect(() => {
		let seq = 0;
		const show = (next: FormRequest): boolean => {
			if (!editableNations().length) {
				window.EEMTS_UI?.toast(READ_ONLY, 'warning');
				return true;
			}
			lastRequest = next;
			setRequest(next);
			return true;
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
		};
		return () => {
			delete window.EEMTS_ReactForms;
		};
	}, []);

	if (!request) return null;
	const close = () => setRequest(null);
	return request.kind === 'workshop' ? <WorkshopForm key={request.seq} request={request.data} onClose={close} /> : <ImplementationForm key={request.seq} request={request.data} onClose={close} />;
}

/** Hands a failed form back to the legacy modal. */
export function fallBackToLegacy(): void {
	delete window.EEMTS_ReactForms;
	const req = lastRequest;
	lastRequest = null;
	if (!req) return;
	const open = window.EEMTS_Modals?.[LEGACY_OPENERS[req.kind]];
	if (typeof open !== 'function') return;
	if (req.kind === 'implementation') {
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
		document.body.classList.remove('modal-open');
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
