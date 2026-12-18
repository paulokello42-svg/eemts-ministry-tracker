/**
 * Portal-wide React confirmation dialog replacing Bootstrap's #eemtsConfirmModal.
 * Registers window.EEMTS_ReactConfirm so window.EEMTS_UI.confirmDialog() hands off to React first
 * and keeps the legacy Bootstrap modal only as a fallback when React is off or throws.
 */
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { tr, useLocaleVersion } from '../i18n';
import { Button } from './Button';
import { Modal } from './Modal';

interface ConfirmRequest {
	title: string;
	message: string;
	confirmLabel: string;
	isDanger: boolean;
	resolve: (confirmed: boolean) => void;
}

export function ConfirmHost() {
	useLocaleVersion();
	const [current, setCurrent] = useState<ConfirmRequest | null>(null);
	const queue = useRef<ConfirmRequest[]>([]);
	const activeRef = useRef<ConfirmRequest | null>(null);

	useEffect(() => {
		const pump = () => {
			if (activeRef.current || !queue.current.length) return;
			const next = queue.current.shift()!;
			activeRef.current = next;
			setCurrent(next);
		};
		window.EEMTS_ReactConfirm = {
			ask(title: string, message: string, confirmLabel = 'Confirm', isDanger = false): Promise<boolean> {
				return new Promise<boolean>((resolve) => {
					queue.current.push({
						title: title || 'Please Confirm',
						message: message || '',
						confirmLabel: confirmLabel || 'Confirm',
						isDanger: Boolean(isDanger),
						resolve,
					});
					pump();
				});
			},
		};
		const pending = queue.current;
		return () => {
			delete window.EEMTS_ReactConfirm;
			if (activeRef.current) {
				activeRef.current.resolve(false);
				activeRef.current = null;
			}
			while (pending.length) {
				pending.shift()!.resolve(false);
			}
		};
	}, []);

	const settle = (result: boolean) => {
		const done = activeRef.current;
		activeRef.current = null;
		setCurrent(null);
		done?.resolve(result);
		if (queue.current.length) {
			const next = queue.current.shift()!;
			activeRef.current = next;
			setCurrent(next);
		}
	};

	return (
		<Modal
			open={current !== null}
			onClose={() => settle(false)}
			title={current ? tr(current.title) : ''}
			layer="top"
			role="alertdialog"
			actions={
				<>
					<Button size="sm" variant="outline" onClick={() => settle(false)}>
						{tr('Cancel')}
					</Button>
					<Button size="sm" variant={current?.isDanger ? 'danger' : 'primary'} onClick={() => settle(true)}>
						{tr(current?.confirmLabel ?? 'Confirm')}
					</Button>
				</>
			}
		>
			<p className="tw-mb-0 tw-text-eemts-text eemts-ui-small">{current?.message ? tr(current.message) : ''}</p>
		</Modal>
	);
}

/** Mounts the confirm dialog host once on document.body (called by main.tsx). */
export function mountConfirm(doc: Document = document): Root {
	const host = doc.createElement('div');
	host.setAttribute('data-eemts-react-confirm', '');
	doc.body.appendChild(host);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<ConfirmHost />
		</StrictMode>,
	);
	return root;
}
