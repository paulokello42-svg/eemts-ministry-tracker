/**
 * Serves the record forms to the whole portal: registers window.EEMTS_ReactForms, which modals.js
 * calls first (EEMTS_Modals.open*Modal). Mounted once per page, outside any tab pane.
 *
 * If a form throws, the boundary unregisters the React forms and reopens the same request in the
 * legacy modal, so a bug never blocks data entry.
 */
import { Component, StrictMode, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { getLegacy } from '../legacy';
import { WorkshopForm, type WorkshopRequest } from './WorkshopForm';

type FormRequest = { kind: 'workshop'; seq: number; data: WorkshopRequest };

let lastRequest: FormRequest | null = null;

function editableNations(): string[] {
	const ctx = getLegacy().getState().context as { editableNations?: unknown[] } | null;
	return (ctx?.editableNations ?? []).map(String);
}

export function FormsHost() {
	const [request, setRequest] = useState<FormRequest | null>(null);

	useEffect(() => {
		let seq = 0;
		window.EEMTS_ReactForms = {
			openWorkshop(row, defaultProgramId = 0, defaultNation = '') {
				if (!editableNations().length) {
					window.EEMTS_UI?.toast('Your role has read-only access for the selected jurisdiction.', 'warning');
					return true;
				}
				seq += 1;
				const next: FormRequest = { kind: 'workshop', seq, data: { row, programId: defaultProgramId, nation: String(defaultNation || '') } };
				lastRequest = next;
				setRequest(next);
				return true;
			},
		};
		return () => {
			delete window.EEMTS_ReactForms;
		};
	}, []);

	if (!request) return null;
	return <WorkshopForm key={request.seq} request={request.data} onClose={() => setRequest(null)} />;
}

/** Hands a failed form back to the legacy modal. */
export function fallBackToLegacy(): void {
	delete window.EEMTS_ReactForms;
	const req = lastRequest;
	lastRequest = null;
	const open = window.EEMTS_Modals?.openWorkshopModal;
	if (req && typeof open === 'function') {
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
