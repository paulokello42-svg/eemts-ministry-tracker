/**
 * Portal-wide React overlays host.
 * Mounted once in main.tsx alongside ConfirmHost; registers window.EEMTS_ReactOverlays so both
 * React screens and legacy scripts open native React modals & drawers (0 Bootstrap JS).
 */
import { StrictMode, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DrilldownSpec, RecordType } from '../legacy';
import { CommandSearchModal } from './CommandSearchModal';
import { HealthGlossaryModal } from './HealthGlossaryModal';
import { OfflineReviewModal } from './OfflineReviewModal';
import { RecordDetailDrawer, type DrawerView } from './RecordDetailDrawer';

export function OverlaysHost() {
	const [glossaryOpen, setGlossaryOpen] = useState(false);
	const [cmdOpen, setCmdOpen] = useState(false);
	const [offlineOpen, setOfflineOpen] = useState(false);
	const [drawerStack, setDrawerStack] = useState<DrawerView[]>([]);

	useEffect(() => {
		const api: EemtsReactOverlays = {
			openHealthGlossary: () => {
				setGlossaryOpen(true);
				return true;
			},
			openCommandSearch: () => {
				setCmdOpen(true);
				return true;
			},
			openOfflineReview: () => {
				setOfflineOpen(true);
				return true;
			},
			openRecord: (type: RecordType, code: string, opts?: { pushSpec?: DrilldownSpec }) => {
				if (opts?.pushSpec) {
					setDrawerStack((prev) => [...prev, { view: 'cohort', spec: opts.pushSpec! }, { view: 'record', type, code }]);
				} else {
					setDrawerStack([{ view: 'record', type, code }]);
				}
				return true;
			},
			openDrilldown: (spec: DrilldownSpec) => {
				setDrawerStack([{ view: 'cohort', spec }]);
				return true;
			},
		};
		window.EEMTS_ReactOverlays = api;
		return () => {
			if (window.EEMTS_ReactOverlays === api) delete window.EEMTS_ReactOverlays;
		};
	}, []);

	const currentDrawer = drawerStack.length > 0 ? drawerStack[drawerStack.length - 1]! : null;

	return (
		<>
			<HealthGlossaryModal open={glossaryOpen} onClose={() => setGlossaryOpen(false)} />
			<CommandSearchModal open={cmdOpen} onClose={() => setCmdOpen(false)} />
			<OfflineReviewModal open={offlineOpen} onClose={() => setOfflineOpen(false)} />
			<RecordDetailDrawer
				current={currentDrawer}
				canGoBack={drawerStack.length > 1}
				onBack={() => setDrawerStack((prev) => prev.slice(0, -1))}
				onInspectRecord={(type, code) => setDrawerStack((prev) => [...prev, { view: 'record', type, code }])}
				onClose={() => setDrawerStack([])}
			/>
		</>
	);
}

/** Mounts the portal overlays host once on document.body (called by main.tsx). */
export function mountOverlays(doc: Document = document): Root {
	const host = doc.createElement('div');
	host.setAttribute('data-eemts-react-overlays', '');
	doc.body.appendChild(host);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<OverlaysHost />
		</StrictMode>,
	);
	return root;
}
