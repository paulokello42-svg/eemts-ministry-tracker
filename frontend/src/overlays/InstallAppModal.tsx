/**
 * Clean Step-by-Step Install EEMTS App Guide Modal (PWA).
 * Replaces legacy Bootstrap #eemtsInstallModal in state.js + portal-shell.php.
 */
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { Button, Modal } from '../ui';

export function InstallAppModal({ spec, onClose }: { spec: EemtsInstallGuideSpec | null; onClose: () => void }) {
	useLocaleVersion();
	const open = Boolean(spec);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(window.location.href);
			window.EEMTS_UI?.toast('EEMTS portal link copied! Paste it into Chrome, Edge, or Safari.', 'success');
		} catch {
			window.EEMTS_UI?.toast('Copy the address from your browser bar to open EEMTS in Chrome, Edge, or Safari.', 'info');
		}
	};

	return (
		<Modal open={open} onClose={onClose} title={tr('Install EEMTS App')}>
			{spec && (
				<>
					<div className="tw-flex tw-items-center tw-justify-between tw-flex-wrap tw-gap-2 tw-mb-4">
						<span className="eemts-delta-pill eemts-delta-blue">{`${spec.deviceLabel} • ${spec.browserLabel}`}</span>
						<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Full-screen · Fast · Offline ready')}</span>
					</div>

					{spec.hasNativePrompt && spec.onTriggerNative && (
						<div className="tw-mb-4">
							<Button variant="primary" className="tw-w-full" onClick={spec.onTriggerNative}>
								<Icon name="download" className="eemts-icon-sm" /> {tr('Install EEMTS App Now')}
							</Button>
						</div>
					)}

					<div dangerouslySetInnerHTML={{ __html: spec.stepsHtml }} />

					{spec.needsCopy && (
						<div className="tw-mt-4 tw-pt-4 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border">
							<Button variant="light-blue" className="tw-w-full" onClick={() => void handleCopy()}>
								<Icon name="copy" className="eemts-icon-sm" /> {tr('Copy EEMTS Portal Link')}
							</Button>
						</div>
					)}
				</>
			)}
		</Modal>
	);
}
