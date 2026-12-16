/**
 * Evangelism Explosion International — Internal Terms, Privacy & Child Safeguarding Policy Modal.
 *
 * 6.11.1: the shared Segmented tabs (arrow keys, tab/tabpanel roles), a "last updated" line, a plain-language
 * "In short" summary on every tab for field leaders reading in a second language, body text at reading size,
 * and the two 6.11 topics the policy did not cover: story comments and passkeys.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { currentLocale, tr } from '../i18n';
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

function InShort({ children }: { children: ReactNode }) {
	return (
		<div className="eemts-policy-short">
			<p className="eemts-policy-short-title">{tr('In short')}</p>
			<ul className="eemts-policy-short-list">{children}</ul>
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="eemts-policy-section">
			<h3 className="eemts-policy-h">{title}</h3>
			{children}
		</section>
	);
}

export function PolicyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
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
				<Button variant="primary" size="sm" onClick={onClose}>
					{tr('Close')}
				</Button>
			}
		>
			<div className="eemts-policy">
				<p className="eemts-policy-meta">
					{tr('Evangelism Explosion International')} · {tr('Last updated')} {formatUpdated(POLICY_UPDATED)}
				</p>
				<Segmented
					mode="tabs"
					label={tr('Policy sections')}
					controls={panelId}
					options={TABS.map((t) => ({ value: t.value, label: tr(t.label) }))}
					value={tab}
					onChange={setTab}
					className="eemts-policy-tabs"
				/>

				<div id={panelId} key={tab} role="tabpanel" aria-label={tr(TABS.find((t) => t.value === tab)?.label ?? '')} className="eemts-policy-panel" tabIndex={0}>
					{tab === 'terms' && (
						<>
							<InShort>
								<li>EEMTS is for EE staff and partners only. Nobody can sign up on their own.</li>
								<li>Keep your PIN and codes to yourself. Every sign-in and change is recorded.</li>
								<li>All ministry data belongs exclusively to Evangelism Explosion (EE) ministries — never to any AI system, Antigravity, Anthropic, or any third-party AI provider. Any infringement is a grave violation.</li>
							</InShort>
							<Section title="1. Strictly Internal Affiliated Use Only">
								<p>
									The <strong>EE Ministry Tracking System (EEMTS)</strong> is an internal ministry reporting platform operated exclusively for{' '}
									<strong>Evangelism Explosion International (EEI)</strong> and its officially affiliated national, regional, and continental ministries.
									Public registration is disabled. Access is given only to verified Evangelism Explosion personnel and ministry partners, after an
									administrator checks each request.
								</p>
							</Section>
							<Section title="2. Account, PIN & Biometric Security">
								<p>
									Never share your 4-digit Login PIN, Welcome Setup Link, or Authenticator App codes, and never let anyone else use your session. All
									sign-ins, approvals, and administrative changes are logged for ministry accountability.
								</p>
								<p>
									Fingerprint and Face ID sign-in use <strong>passkeys</strong>. Your fingerprint or face is checked by your own device and never leaves
									it. EEMTS stores only a public key, which cannot be used to rebuild your fingerprint or face. You can remove a passkey at any time in
									your profile.
								</p>
							</Section>
							<Section title="3. Exclusive EE Data Ownership & AI Protection">
								<p>
									All ministry records, exported CSV reports, contact details, metrics, media, and stories in EEMTS belong{' '}
									<strong>exclusively to Evangelism Explosion (EE) ministries</strong>. This data does{' '}
									<strong>not belong to AI, Antigravity, Anthropic, or any other AI system or provider</strong>, and may never be claimed, harvested,
									repurposed, or used for AI model training outside explicit written EEI authorization. Any infringement constitutes a{' '}
									<strong>grave violation</strong> of EEI ministry trust, governance, and data protection standards. Use EEMTS records strictly to
									advance the Gospel, steward ministry resources, and support local churches.
								</p>
							</Section>
						</>
					)}

					{tab === 'privacy' && (
						<>
							<InShort>
								<li>All EEMTS data belongs exclusively to EE ministries — never to AI, Antigravity, Anthropic, or any other AI. Any infringement is a grave violation.</li>
								<li>EE collects only what it needs to run training and report on it.</li>
								<li>No advertising or tracking cookies. Your sign-in cookie ends after 30 minutes of inactivity.</li>
								<li>Story comments are seen only by that story&rsquo;s national team and are never published.</li>
								<li>To see, correct or delete your data, write to communications@eeworks.org.</li>
							</InShort>
							<Section title="1. Exclusive EE Ownership & Prohibition of AI Claims">
								<p>
									Evangelism Explosion International (Arden, NC) is the sole Data Controller and exclusive owner of all ministry data stored in EEMTS.
									All records, stories, personnel details, and reports belong <strong>to EE ministries only</strong> — they do{' '}
									<strong>not belong to AI, Antigravity, Anthropic, or any other AI service or model</strong>. Any unauthorized claim, retention,
									extraction, or training use of EE ministry data is strictly prohibited and treated as a <strong>grave violation</strong>.
								</p>
							</Section>
							<Section title="2. Information Collected">
								<p>
									We collect only what is needed to verify leaders and steward global training impact: your profile (name, email, nation, role, and an
									optional phone and photo), workshop and church implementation reports, field stories, and security and performance logs.
								</p>
							</Section>
							<Section title="3. Story Comments">
								<p>
									Comments on a story can be read only by that story&rsquo;s national team and the people who manage it. They are working notes: they
									are never published with the story, shared with other nations, or sent by email. You can edit or delete your own comments.
								</p>
							</Section>
							<Section title="4. Strictly Necessary Cookies & Offline Storage">
								<p>
									EEMTS uses <strong>no advertising or third-party tracking cookies</strong>. It uses only what it needs to work: a sign-in cookie that
									only the server can read (<code>eemts_auth_token</code>) and that ends after 30 minutes of inactivity, <code>localStorage</code> for
									your language and offline dashboard, and IndexedDB to keep field reports safe until a connection returns.
								</p>
							</Section>
							<Section title="5. Configured Integrations & Your Data Rights">
								<p>
									Where your administrator has explicitly enabled them, EEMTS transmits only the minimum payload required to deliver a requested feature
									(such as transactional email alerts, optional translation, or an EE-owned Google Drive backup copy of stories). No external provider
									acquires ownership or training rights over EE ministry data. To see, correct, or delete your personal profile, contact{' '}
									<strong>communications@eeworks.org</strong> or your System Administrator.
								</p>
							</Section>
						</>
					)}

					{tab === 'safeguarding' && (
						<>
							<InShort>
								<li>Before you upload a child&rsquo;s photo, video or story, get a parent&rsquo;s or guardian&rsquo;s permission.</li>
								<li>Record the answer in Story Studio: Yes, No, or Yes with conditions.</li>
								<li>In sensitive places, use first names only and hide faces, signs and addresses.</li>
							</InShort>
							<Section title="1. Child & Youth Protection (Hope for Kids, Kids EE, EE4G)">
								<p>
									Before uploading any photo, video, or story in which a child can be recognised, confirm that a{' '}
									<strong>parent or legal guardian has given permission</strong>, in line with local child-protection law and EEI safeguarding
									standards. Record the answer in EE Story Studio&rsquo;s permission field.
								</p>
							</Section>
							<Section title="2. Sensitive & Restricted-Access Nations">
								<p>
									To protect believers in restricted-access regions, use <strong>first names or initials only</strong>, leave out recognisable church
									buildings and street addresses, and check that photos do not put trainers, pastors, or new believers at risk.
								</p>
							</Section>
						</>
					)}
				</div>
			</div>
		</Modal>
	);
}
