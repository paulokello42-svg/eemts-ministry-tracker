/**
 * Evangelism Explosion International — Internal Terms, Privacy & Child Safeguarding Policy Modal.
 *
 * 6.11.3: Institutional header crest with Effective pill, sticky Segmented tabs (arrow keys,
 * tab/tabpanel roles), icon-aligned "In short" summary, numbered editorial articles, and a
 * dedicated EE Data Ownership & Anti-AI governance callout.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { currentLocale, tr, useLocaleVersion } from '../i18n';
import { Button, Modal, Segmented } from '../ui';

type PolicyTab = 'terms' | 'privacy' | 'safeguarding';

/** Change this date whenever the policy text changes. */
export const POLICY_UPDATED = '2026-12-17';

const TABS: ReadonlyArray<{ value: PolicyTab; label: string }> = [
	{ value: 'terms', label: 'Terms of Use' },
	{ value: 'privacy', label: 'Privacy' },
	{ value: 'safeguarding', label: 'Child Safeguarding' },
];

function formatUpdated(iso: string): string {
	const [y, m, d] = iso.split('-').map(Number);
	try {
		return new Intl.DateTimeFormat(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y!, m! - 1, d!)));
	} catch {
		return iso;
	}
}

function InShort({ items }: { items: ReactNode[] }) {
	return (
		<div className="eemts-policy-short">
			<p className="eemts-policy-short-title">{tr('At a Glance')}</p>
			<ul className="eemts-policy-short-list">
				{items.map((item, idx) => (
					<li key={idx}>
						<span className="eemts-policy-short-icon" aria-hidden="true">
							<Icon name="check" className="eemts-icon-xs" />
						</span>
						<span>{item}</span>
					</li>
				))}
			</ul>
		</div>
	);
}

function Section({
	num,
	title,
	highlight = false,
	children,
}: {
	num: string;
	title: string;
	highlight?: boolean;
	children: ReactNode;
}) {
	return (
		<section className={`eemts-policy-section${highlight ? ' is-highlight' : ''}`}>
			<div className="eemts-policy-article-head">
				<span className="eemts-policy-num" aria-hidden="true">
					{highlight ? <Icon name="shieldCheck" className="eemts-icon-xs" /> : num}
				</span>
				<h3 className="eemts-policy-h">{title}</h3>
			</div>
			<div className="eemts-policy-body">{children}</div>
		</section>
	);
}

export function PolicyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const [tab, setTab] = useState<PolicyTab>('terms');
	const panelId = 'eemts-policy-panel';

	useEffect(() => {
		if (open) setTab('terms');
	}, [open]);

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tr('EE Internal Policies')}
			size="lg"
			actions={
				<>
					<Button variant="outline" size="sm" onClick={() => window.print()}>
						{tr('Print')}
					</Button>
					<Button variant="primary" size="sm" onClick={onClose}>
						{tr('Close')}
					</Button>
				</>
			}
		>
			<div className="eemts-policy">
				<header className="eemts-policy-header">
					<div className="eemts-policy-brand">
						<span className="eemts-policy-crest" aria-hidden="true">
							<Icon name="shieldCheck" className="eemts-icon-sm" />
						</span>
						<div>
							<p className="eemts-policy-org">{tr('Evangelism Explosion International')}</p>
							<p className="eemts-policy-sub">{tr('Internal Governance & Stewardship Standards')}</p>
						</div>
					</div>
					<span className="eemts-policy-updated-pill">
						{tr('Effective')} {formatUpdated(POLICY_UPDATED)}
					</span>
				</header>

				<div className="eemts-policy-tabs-wrap">
					<Segmented
						mode="tabs"
						label={tr('Policy sections')}
						controls={panelId}
						options={TABS.map((t) => ({ value: t.value, label: tr(t.label) }))}
						value={tab}
						onChange={setTab}
						className="eemts-policy-tabs"
					/>
				</div>

				<div id={panelId} key={tab} role="tabpanel" aria-label={tr(TABS.find((t) => t.value === tab)?.label ?? '')} className="eemts-policy-panel" tabIndex={0}>
					{tab === 'terms' && (
						<>
							<InShort
								items={[
									tr('EEMTS is for EE staff and partners only. Nobody can sign up on their own.'),
									tr('Keep your PIN and codes to yourself. Every sign-in and change is recorded.'),
									tr('All ministry data belongs exclusively to Evangelism Explosion (EE) ministries — never to any AI system, Antigravity, Anthropic, or any third-party AI provider. Any infringement is a grave violation.'),
								]}
							/>
							<Section num="01" title={tr('Strictly Internal Affiliated Use Only')}>
								<p>
									{tr('The EE Ministry Tracking System (EEMTS) is an internal ministry reporting platform operated exclusively for Evangelism Explosion International (EEI) and its officially affiliated national, regional, and continental ministries. Public registration is disabled. Access is given only to verified Evangelism Explosion personnel and ministry partners, after an administrator checks each request.')}
								</p>
							</Section>
							<Section num="02" title={tr('Account, PIN & Biometric Security')}>
								<p>
									{tr('Never share your 4-digit Login PIN, Welcome Setup Link, or Authenticator App codes, and never let anyone else use your session. All sign-ins, approvals, and administrative changes are logged for ministry accountability.')}
								</p>
								<p>
									{tr('Fingerprint and Face ID sign-in use passkeys. Your fingerprint or face is checked by your own device and never leaves it. EEMTS stores only a public key, which cannot be used to rebuild your fingerprint or face. You can remove a passkey at any time in your profile.')}
								</p>
							</Section>
							<Section num="03" title={tr('Exclusive EE Data Ownership & AI Protection')} highlight>
								<p>
									{tr('All ministry records, exported CSV reports, contact details, metrics, media, and stories in EEMTS belong exclusively to Evangelism Explosion (EE) ministries. This data does not belong to AI, Antigravity, Anthropic, or any other AI system or provider, and may never be claimed, harvested, repurposed, or used for AI model training outside explicit written EEI authorization. Any infringement constitutes a grave violation of EEI ministry trust, governance, and data protection standards. Use EEMTS records strictly to advance the Gospel, steward ministry resources, and support local churches.')}
								</p>
							</Section>
						</>
					)}

					{tab === 'privacy' && (
						<>
							<InShort
								items={[
									tr('All EEMTS data belongs exclusively to EE ministries — never to AI, Antigravity, Anthropic, or any other AI. Any infringement is a grave violation.'),
									tr('EE collects only what it needs to run training and report on it.'),
									tr('No advertising or tracking cookies. Your sign-in cookie ends after 30 minutes of inactivity.'),
									tr('Story comments are seen only by that story’s national team and are never published.'),
									tr('To see, correct or delete your data, write to communications@eeworks.org.'),
								]}
							/>
							<Section num="01" title={tr('Exclusive EE Ownership & Prohibition of AI Claims')} highlight>
								<p>
									{tr('Evangelism Explosion International (Arden, NC) is the sole Data Controller and exclusive owner of all ministry data stored in EEMTS. All records, stories, personnel details, and reports belong to EE ministries only — they do not belong to AI, Antigravity, Anthropic, or any other AI service or model. Any unauthorized claim, retention, extraction, or training use of EE ministry data is strictly prohibited and treated as a grave violation.')}
								</p>
							</Section>
							<Section num="02" title={tr('Information Collected')}>
								<p>
									{tr('We collect only what is needed to verify leaders and steward global training impact: your profile (name, email, nation, role, and an optional phone and photo), workshop and church implementation reports, field stories, and security and performance logs.')}
								</p>
							</Section>
							<Section num="03" title={tr('Story Comments')}>
								<p>
									{tr('Comments on a story can be read only by that story’s national team and the people who manage it. They are working notes: they are never published with the story, shared with other nations, or sent by email. You can edit or delete your own comments.')}
								</p>
							</Section>
							<Section num="04" title={tr('Strictly Necessary Cookies & Offline Storage')}>
								<p>
									{tr('EEMTS uses no advertising or third-party tracking cookies. It uses only what it needs to work: a sign-in cookie that only the server can read (eemts_auth_token) and that ends after 30 minutes of inactivity, localStorage for your language and offline dashboard, and IndexedDB to keep field reports safe until a connection returns.')}
								</p>
							</Section>
							<Section num="05" title={tr('Configured Integrations & Your Data Rights')}>
								<p>
									{tr('Where your administrator has explicitly enabled them, EEMTS transmits only the minimum payload required to deliver a requested feature (such as transactional email alerts, optional translation, or an EE-owned Google Drive backup copy of stories). No external provider acquires ownership or training rights over EE ministry data. To see, correct, or delete your personal profile, contact communications@eeworks.org or your System Administrator.')}
								</p>
							</Section>
						</>
					)}

					{tab === 'safeguarding' && (
						<>
							<InShort
								items={[
									tr('Before you upload a child’s photo, video or story, get a parent’s or guardian’s permission.'),
									tr('Record the answer in Story Studio: Yes, No, or Yes with conditions.'),
									tr('In sensitive places, use first names only and hide faces, signs and addresses.'),
								]}
							/>
							<Section num="01" title={tr('Child & Youth Protection (Hope for Kids, Kids EE, EE4G)')} highlight>
								<p>
									{tr('Before uploading any photo, video, or story in which a child can be recognised, confirm that a parent or legal guardian has given permission, in line with local child-protection law and EEI safeguarding standards. Record the answer in EE Story Studio’s permission field.')}
								</p>
							</Section>
							<Section num="02" title={tr('Sensitive & Restricted-Access Nations')}>
								<p>
									{tr('To protect believers in restricted-access regions, use first names or initials only, leave out recognisable church buildings and street addresses, and check that photos do not put trainers, pastors, or new believers at risk.')}
								</p>
							</Section>
						</>
					)}
				</div>
			</div>
		</Modal>
	);
}
