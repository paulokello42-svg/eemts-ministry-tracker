/**
 * Evangelism Explosion International — Internal Terms, Privacy & Child Safeguarding Policy Modal.
 * Replaces legacy Bootstrap #eemtsPolicyModal in portal-shell.php.
 */
import { useEffect, useState } from 'react';
import { tr } from '../i18n';
import { Button, Modal } from '../ui';

type PolicyTab = 'terms' | 'privacy' | 'safeguarding';

export function PolicyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	const [tab, setTab] = useState<PolicyTab>('terms');

	useEffect(() => {
		if (open) setTab('terms');
	}, [open]);

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tr('Evangelism Explosion International — Internal Policies')}
			size="lg"
			actions={
				<Button variant="primary" size="sm" onClick={onClose}>
					{tr('Close')}
				</Button>
			}
		>
			<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4" role="tablist" aria-label={tr('Policy sections')}>
				{(
					[
						['terms', 'Internal Terms of Use'],
						['privacy', 'Privacy & Storage Notice'],
						['safeguarding', 'Child Safeguarding & Media'],
					] as const
				).map(([id, label]) => (
					<Button
						key={id}
						variant={tab === id ? 'primary' : 'outline'}
						size="sm"
						role="tab"
						aria-selected={tab === id}
						onClick={() => setTab(id)}
					>
						{tr(label)}
					</Button>
				))}
			</div>

			<div
				className="tw-bg-eemts-surface tw-p-4 md:tw-p-6 tw-rounded-eemts-card tw-border tw-border-solid tw-border-eemts-border eemts-ui-small"
				style={{ lineHeight: 1.65 }}
			>
				{tab === 'terms' && (
					<div>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">1. Strictly Internal Affiliated Use Only</h6>
						<p className="tw-mb-4">
							The <strong>EE Ministry Tracking System (EEMTS)</strong> is an internal ministry reporting platform operated exclusively for{' '}
							<strong>Evangelism Explosion International (EEI)</strong> and its officially affiliated national, regional, and continental ministries.
							Public registration is disabled; access is granted solely to verified Evangelism Explosion personnel and ministry partners following
							manual administrative verification.
						</p>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">2. Account, PIN &amp; Biometric Security</h6>
						<p className="tw-mb-4">
							Authorized leaders must never share their personal 4-digit Login PIN, Welcome Setup Link, or Authenticator App 2FA codes, nor allow
							unauthorized individuals to access their session. All login attempts, approvals, and administrative changes are logged for ministry
							accountability.
						</p>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">3. Responsible Stewardship of Ministry Data</h6>
						<p className="tw-mb-0">
							Exported CSV reports, contact details, and stories remain the confidential property of Evangelism Explosion International and may only
							be used to advance the Gospel, steward ministry resources, and support local churches.
						</p>
					</div>
				)}

				{tab === 'privacy' && (
					<div>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">1. Data Controller &amp; Information Collected</h6>
						<p className="tw-mb-4">
							Evangelism Explosion International (Arden, NC) acts as Data Controller for EEMTS. We collect only the information required to verify
							leader identity and steward global training impact: leader profile details (name, email, nation, role, optional phone and photo),
							workshop and church implementation reports, field stories, and security/performance telemetry.
						</p>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">2. Strictly Necessary Cookies &amp; Offline Storage</h6>
						<p className="tw-mb-4">
							EEMTS uses <strong>zero advertising or third-party tracking cookies</strong>. It uses only strictly necessary storage: a 30-minute
							sliding inactivity HTTP-only session cookie (<code>eemts_auth_token</code>), <code>localStorage</code> for language and offline
							dashboard caching, and IndexedDB to queue field submissions in low-connectivity regions.
						</p>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">3. External Sub-Processors &amp; Data Rights</h6>
						<p className="tw-mb-0">
							Where enabled by your Administrator, EEMTS transmits data strictly to deliver core features via authenticated SMTP (Welcome Setup, PIN
							Reset, and Ministry Alerts), Google Gemini / Translation API (language translation), and Google Drive (secondary story backup). To
							request access, correction, or erasure of your personal profile, contact <strong>communications@eeworks.org</strong> or your System
							Administrator.
						</p>
					</div>
				)}

				{tab === 'safeguarding' && (
					<div>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">1. Child &amp; Youth Protection (Hope for Kids, Kids EE, EE4G)</h6>
						<p className="tw-mb-4">
							Before uploading any identifiable photograph, video, or story featuring children or minors, authorized leaders must confirm that
							verifiable <strong>parental or legal guardian consent</strong> has been obtained in compliance with local child-protection laws and EEI
							safeguarding standards.
						</p>
						<h6 className="tw-font-semibold eemts-text-blue tw-mb-2">2. Sensitive &amp; Restricted-Access Nations</h6>
						<p className="tw-mb-0">
							To protect believers serving in restricted-access regions, use <strong>first names or initials only</strong>, avoid publishing
							recognizable church landmarks or street addresses in story captions, and confirm that uploaded photos do not compromise the safety of
							trainers, pastors, or new believers.
						</p>
					</div>
				)}
			</div>
		</Modal>
	);
}
