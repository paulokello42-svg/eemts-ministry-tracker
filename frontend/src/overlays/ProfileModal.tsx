/**
 * My Profile & Account Security Settings Modal (Profile, Avatar, 4-Digit PIN, Passkeys, TOTP 2FA,
 * Workspace Theme & Notification Preferences, Offline Queue Sync, Report a Bug).
 * Replaces legacy Bootstrap #eemtsProfileModal + openProfileModal() in state.js.
 */
import { useCallback, useEffect, useId, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { apiFetch, apiPost, getLegacy } from '../legacy';
import {
	fetchVapidStatus,
	getCurrentSubscription,
	isPushSupported,
	sendTestPush,
	subscribeDevicePush,
	unsubscribeDevicePush,
} from '../runtime/push';
import { Alert, Button, FieldError, Label, Modal, Segmented, controlClass } from '../ui';
import { useLegacyState } from '../useLegacyState';

interface UserProfile {
	firstName?: string;
	lastName?: string;
	fullName?: string;
	nation?: string;
	role?: string;
	email?: string;
	phoneCountryCode?: string;
	phoneNumber?: string;
	avatarUrl?: string;
}

interface PasskeyItem {
	id: number;
	deviceLabel: string;
	createdAt?: string;
}

interface PendingAvatar {
	base64: string;
	filename: string;
	mimeType: string;
}

interface PasskeyListResponse {
	totpEnabled?: boolean;
	passkeys?: PasskeyItem[];
}

interface UserPreferencesPayload {
	landingScopeMode?: string;
	notifyMilestones?: boolean;
	notifyDigest?: boolean;
	pushMilestones?: boolean;
	pushRestocks?: boolean;
	pushOverdue?: boolean;
	pushWeeklyDigest?: boolean;
}

interface UserPreferencesResponse {
	preferences?: UserPreferencesPayload;
}

interface PushTestStatus {
	tone: 'success' | 'warning' | 'danger';
	message: string;
}

function readStoredThemePref(): 'system' | 'light' | 'dark' {
	try {
		const saved = localStorage.getItem('eemts_theme');
		if (saved === 'light' || saved === 'dark') return saved;
	} catch {
		// ignore
	}
	return 'system';
}

function applyAvatarToNavbar(profile: UserProfile): void {
	const imgEl = document.getElementById('eemts-avatar-img') as HTMLImageElement | null;
	const initEl = document.getElementById('eemts-avatar-initials');
	const badge = document.getElementById('eemts-user-badge');
	const mn = document.getElementById('eemts-user-menu-name');
	if (profile.avatarUrl && imgEl) {
		imgEl.src = profile.avatarUrl;
		imgEl.style.display = 'inline-block';
		if (initEl) initEl.style.display = 'none';
	} else {
		if (imgEl) imgEl.style.display = 'none';
		if (initEl) initEl.style.display = 'inline-flex';
	}
	if (profile.fullName) {
		const first = profile.firstName || profile.fullName.split(/\s+/)[0] || '';
		if (badge) badge.textContent = first;
		if (mn) mn.textContent = profile.fullName;
	}
}

function buildPasskeyRegistrationPayload(cred: PublicKeyCredential, label: string) {
	const toB64Url = (buf: ArrayBuffer) =>
		btoa(String.fromCharCode(...new Uint8Array(buf)))
			.replace(/\+/g, '-')
			.replace(/\//g, '_')
			.replace(/=+$/, '');
	const resp = cred.response as AuthenticatorAttestationResponse & {
		getPublicKey?: () => ArrayBuffer | null;
		getAuthenticatorData?: () => ArrayBuffer;
		getPublicKeyAlgorithm?: () => number;
	};
	if (!resp || typeof resp.getPublicKey !== 'function' || typeof resp.getAuthenticatorData !== 'function') {
		throw new Error('This browser cannot export a passkey public key. Please update your browser to enable Fingerprint / Face ID.');
	}
	const spki = resp.getPublicKey();
	if (!spki) throw new Error('This authenticator uses an unsupported key type.');
	return {
		credentialId: btoa(String.fromCharCode(...new Uint8Array(cred.rawId))),
		deviceLabel: label,
		clientDataJSON: toB64Url(resp.clientDataJSON),
		authenticatorData: toB64Url(resp.getAuthenticatorData()),
		publicKey: toB64Url(spki),
		publicKeyAlgorithm: typeof resp.getPublicKeyAlgorithm === 'function' ? resp.getPublicKeyAlgorithm() : -7,
	};
}

export function ProfileModal({
	open,
	onClose,
	onOpenBugReport,
}: {
	open: boolean;
	onClose: () => void;
	onOpenBugReport: () => void;
}) {
	useLocaleVersion();
	const context = useLegacyState((s) => s.context);
	// 6.9.5: roles that must use 2FA (admin, global, continent, user managers) cannot turn it off.
	const mfaRequired = Boolean(context?.requiresMfa);

	const [tab, setTab] = useState<'profile' | 'settings'>('profile');
	const [loading, setLoading] = useState(false);

	// Profile form fields
	const [firstName, setFirstName] = useState('');
	const [lastName, setLastName] = useState('');
	const [nation, setNation] = useState('');
	const [role, setRole] = useState('');
	const [email, setEmail] = useState('');
	const [phoneCountryCode, setPhoneCountryCode] = useState('+256');
	const [phoneNumber, setPhoneNumber] = useState('');
	const [avatarPreview, setAvatarPreview] = useState('');
	const [pendingAvatar, setPendingAvatar] = useState<PendingAvatar | null>(null);
	const [firstErr, setFirstErr] = useState('');
	const [lastErr, setLastErr] = useState('');
	const [savingProfile, setSavingProfile] = useState(false);

	// PIN fields
	const [curPin, setCurPin] = useState('');
	const [newPin, setNewPin] = useState('');
	const [savingPin, setSavingPin] = useState(false);

	// Passkeys & 2FA state
	const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
	const [totpEnabled, setTotpEnabled] = useState(false);
	const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
	const [totpCode, setTotpCode] = useState('');
	const [backupCodes, setBackupCodes] = useState<string[]>([]);
	const [disableOpen, setDisableOpen] = useState(false);
	const [disablePin, setDisablePin] = useState('');
	const [totpBusy, setTotpBusy] = useState(false);

	// Preferences state
	const [landingScopeMode, setLandingScopeMode] = useState('remember');
	const [notifyMilestones, setNotifyMilestones] = useState(true);
	const [notifyDigest, setNotifyDigest] = useState(true);
	const [pushMilestones, setPushMilestones] = useState(true);
	const [pushRestocks, setPushRestocks] = useState(true);
	const [pushOverdue, setPushOverdue] = useState(true);
	const [pushWeeklyDigest, setPushWeeklyDigest] = useState(true);
	const [savingPrefs, setSavingPrefs] = useState(false);
	const [syncingQueue, setSyncingQueue] = useState(false);
	const [pushSupported] = useState(() => isPushSupported());
	const [pushAvailable, setPushAvailable] = useState(false);
	const [pushSubscribed, setPushSubscribed] = useState(false);
	const [pushSubCount, setPushSubCount] = useState(0);
	const [pushBusy, setPushBusy] = useState(false);
	const [testingPush, setTestingPush] = useState(false);
	const [pushError, setPushError] = useState('');
	const [pushTestStatus, setPushTestStatus] = useState<PushTestStatus | null>(null);

	const ids = {
		avatar: useId(),
		first: useId(),
		firstErr: useId(),
		last: useId(),
		lastErr: useId(),
		nation: useId(),
		role: useId(),
		email: useId(),
		dial: useId(),
		phone: useId(),
		curPin: useId(),
		newPin: useId(),
		totpCode: useId(),
		disablePin: useId(),
		landing: useId(),
		themeLbl: useId(),
	};

	const worldNations = useMemo(() => window.EEMTS_UI?.getWorldNations?.() ?? [], []);
	const flagPrefix = (flag?: string) => window.EEMTS_UI?.flagEmojiPrefix?.(flag) ?? (flag ? `${flag} ` : '');

	const loadSecurityAndPrefs = useCallback(async () => {
		const [pkRes, prefRes] = await Promise.all([
			apiFetch<PasskeyListResponse>('/auth/passkey/list').catch(() => null),
			apiFetch<UserPreferencesResponse>('/user/preferences').catch(() => null),
		]);
		if (pkRes) {
			setTotpEnabled(Boolean(pkRes.totpEnabled));
			setPasskeys(Array.isArray(pkRes.passkeys) ? pkRes.passkeys : []);
		}
		if (prefRes?.preferences) {
			const pr = prefRes.preferences;
			setLandingScopeMode(pr.landingScopeMode || 'remember');
			setNotifyMilestones(pr.notifyMilestones !== false);
			setNotifyDigest(pr.notifyDigest !== false);
			setPushMilestones(pr.pushMilestones !== false);
			setPushRestocks(pr.pushRestocks !== false);
			setPushOverdue(pr.pushOverdue !== false);
			setPushWeeklyDigest(pr.pushWeeklyDigest !== false);
		}
		if (isPushSupported()) {
			const [vapidRes, browserSub] = await Promise.all([
				fetchVapidStatus().catch(() => null),
				getCurrentSubscription().catch(() => null),
			]);
			if (vapidRes) {
				setPushAvailable(Boolean(vapidRes.available));
				setPushSubCount(Number(vapidRes.subscriptionCount || 0));
			}
			setPushSubscribed(Boolean(browserSub));
		}
	}, []);

	useEffect(() => {
		if (!open) return;
		setTab('profile');
		setFirstErr('');
		setLastErr('');
		setPendingAvatar(null);
		setCurPin('');
		setNewPin('');
		setTotpSetup(null);
		setTotpCode('');
		setBackupCodes([]);
		setDisableOpen(false);
		setDisablePin('');
		setThemePref(readStoredThemePref());

		let active = true;
		setLoading(true);
		const legacyState = window.EEMTS_Legacy?.getState();
		const seed = ((legacyState?.profile as UserProfile | undefined) || (context?.profile as UserProfile | undefined) || {}) as UserProfile;

		const applySeed = (p: UserProfile) => {
			setFirstName(p.firstName || '');
			setLastName(p.lastName || '');
			setNation(p.nation || '');
			setRole(p.role || String(context?.role || ''));
			setEmail(p.email || String(context?.email || ''));
			const nationDial = p.nation
				? worldNations.find((n) => n.name.toLowerCase() === String(p.nation).toLowerCase())?.dial
				: undefined;
			setPhoneCountryCode(p.phoneCountryCode || nationDial || worldNations[0]?.dial || '+256');
			setPhoneNumber(p.phoneNumber || '');
			setAvatarPreview(p.avatarUrl || '');
		};
		applySeed(seed);

		apiFetch<{ profile?: UserProfile }>('/profile')
			.then((res) => {
				if (!active) return;
				if (res?.profile) {
					if (legacyState) legacyState.profile = res.profile;
					applySeed(res.profile);
				}
			})
			.catch(() => {})
			.finally(() => {
				if (active) setLoading(false);
			});

		void loadSecurityAndPrefs();

		return () => {
			active = false;
		};
	}, [open, context, loadSecurityAndPrefs, worldNations]);

	const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
		const f = e.target.files?.[0];
		if (!f) return;
		try {
			const encoded = await window.EEMTS_UI?.compressImageFile?.(f, 512, 0.82);
			if (encoded && typeof encoded.base64 === 'string') {
				const mimeType = String(encoded.mimeType || 'image/jpeg');
				setPendingAvatar({
					base64: encoded.base64,
					filename: String(encoded.filename || f.name || 'avatar.jpg'),
					mimeType,
				});
				setAvatarPreview(`data:${mimeType};base64,${encoded.base64}`);
			}
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Unable to process image.'), 'danger');
		}
	};

	const handleSaveProfile = async (e: FormEvent) => {
		e.preventDefault();
		let bad = false;
		if (!firstName.trim()) {
			setFirstErr(tr('First name is required.'));
			bad = true;
		} else setFirstErr('');
		if (!lastName.trim()) {
			setLastErr(tr('Last name is required.'));
			bad = true;
		} else setLastErr('');
		if (bad) return;

		setSavingProfile(true);
		try {
			const payload: Record<string, unknown> = {
				firstName: firstName.trim(),
				lastName: lastName.trim(),
				nation,
				phoneCountryCode,
				phoneNumber: phoneNumber.trim(),
			};
			if (pendingAvatar) {
				payload.avatarBase64 = pendingAvatar.base64;
				payload.avatarFilename = pendingAvatar.filename;
			}
			const out = await apiPost<{ profile?: UserProfile }>('/profile', payload);
			if (out?.profile) {
				const legacyState = window.EEMTS_Legacy?.getState();
				if (legacyState) {
					legacyState.profile = out.profile;
					if (legacyState.context && typeof legacyState.context === 'object') {
						if (out.profile.fullName) legacyState.context.name = out.profile.fullName;
						if (typeof out.profile.avatarUrl === 'string') legacyState.context.avatarUrl = out.profile.avatarUrl;
					}
				}
				applyAvatarToNavbar(out.profile);
				window.dispatchEvent(new CustomEvent('eemts:data-updated'));
			}
			onClose();
			window.EEMTS_UI?.toast(tr('Profile updated successfully.'), 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Failed to save profile.'), 'danger');
		} finally {
			setSavingProfile(false);
		}
	};

	const handleUpdatePin = async () => {
		setSavingPin(true);
		try {
			await apiPost('/auth/pin/change', { currentPin: curPin.trim(), newPin: newPin.trim() });
			setCurPin('');
			setNewPin('');
			window.EEMTS_UI?.toast(tr('4-digit Login PIN updated successfully.'), 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Unable to update PIN.'), 'danger');
		} finally {
			setSavingPin(false);
		}
	};

	const handleAddPasskey = async () => {
		const em = String(context?.email || email || '');
		if (!em || !navigator.credentials) {
			window.EEMTS_UI?.toast(tr('Biometric Fingerprint / Face ID is not available on this browser.'), 'warning');
			return;
		}
		try {
			const chRes = await apiPost<{ challenge: string }>('/auth/passkey/challenge', { email: em });
			const pad = '='.repeat((4 - (chRes.challenge.length % 4)) % 4);
			const b64 = (chRes.challenge + pad).replace(/-/g, '+').replace(/_/g, '/');
			const chBytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
			const cred = (await navigator.credentials.create({
				publicKey: {
					challenge: chBytes,
					rp: { name: window.EEMTS_CONFIG?.portalTitle || 'EEMTS' },
					user: { id: new TextEncoder().encode(em), name: em, displayName: em },
					pubKeyCredParams: [
						{ alg: -7, type: 'public-key' },
						{ alg: -257, type: 'public-key' },
					],
					authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
					timeout: 45000,
				},
			})) as PublicKeyCredential | null;
			if (cred && cred.rawId) {
				const regPayload = buildPasskeyRegistrationPayload(cred, navigator.platform || 'Biometric Device');
				await apiPost('/auth/passkey/register', regPayload);
				try {
					window.localStorage.setItem('eemts_passkey_cred_id', regPayload.credentialId);
				} catch {
					/* storage unavailable */
				}
				window.EEMTS_UI?.toast(tr('Fingerprint / Face ID enabled for this device!'), 'success');
				await loadSecurityAndPrefs();
			}
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Unable to enroll biometric device.'), 'danger');
		}
	};

	const handleRevokePasskey = async (pkId: number) => {
		try {
			await apiPost('/auth/passkey/revoke', { passkeyId: pkId });
			try {
				window.localStorage.removeItem('eemts_passkey_cred_id');
			} catch {
				/* storage unavailable */
			}
			window.EEMTS_UI?.toast(tr('Biometric passkey revoked.'), 'success');
			await loadSecurityAndPrefs();
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Unable to revoke passkey.'), 'danger');
		}
	};

	const handleStartTotp = async () => {
		setTotpBusy(true);
		try {
			const res = await apiPost<{ secret?: string; otpauthUri?: string }>('/auth/totp/setup', {});
			setTotpSetup({ secret: res.secret || '', otpauthUri: res.otpauthUri || '' });
			setDisableOpen(false);
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Unable to initialize Authenticator 2FA.'), 'danger');
		} finally {
			setTotpBusy(false);
		}
	};

	const handleCopySecret = async () => {
		if (!totpSetup?.secret) return;
		try {
			await navigator.clipboard.writeText(totpSetup.secret);
			window.EEMTS_UI?.toast(tr('Setup key copied to clipboard.'), 'success');
		} catch {
			/* clipboard unavailable */
		}
	};

	const handleConfirmTotp = async () => {
		setTotpBusy(true);
		try {
			const res = await apiPost<{ backupCodes?: string[] }>('/auth/totp/enable', { code: totpCode.trim() });
			setTotpSetup(null);
			setTotpCode('');
			setTotpEnabled(true);
			setBackupCodes(Array.isArray(res.backupCodes) ? res.backupCodes : []);
			window.EEMTS_UI?.toast(tr('Authenticator App 2FA is now active on your account!'), 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Invalid 6-digit code.'), 'danger');
		} finally {
			setTotpBusy(false);
		}
	};

	const handleDisableTotp = async () => {
		setTotpBusy(true);
		try {
			await apiPost('/auth/totp/disable', { pin: disablePin.trim() });
			setDisableOpen(false);
			setDisablePin('');
			setBackupCodes([]);
			setTotpEnabled(false);
			window.EEMTS_UI?.toast(tr('Two-Factor Authenticator App has been disabled.'), 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Unable to disable 2FA.'), 'danger');
		} finally {
			setTotpBusy(false);
		}
	};

	const [themePref, setThemePref] = useState<'system' | 'light' | 'dark'>(() => readStoredThemePref());

	useEffect(() => {
		const onThemeChanged = (ev: Event) => {
			const mode = (ev as CustomEvent<{ mode?: string }>).detail?.mode;
			if (mode === 'system' || mode === 'light' || mode === 'dark') {
				setThemePref(mode);
			} else {
				setThemePref(readStoredThemePref());
			}
		};
		window.addEventListener('eemts:theme-changed', onThemeChanged);
		return () => window.removeEventListener('eemts:theme-changed', onThemeChanged);
	}, []);

	const handleThemeSwitch = (target: 'system' | 'light' | 'dark') => {
		setThemePref(target);
		try {
			if (target === 'system') {
				localStorage.removeItem('eemts_theme');
			} else {
				localStorage.setItem('eemts_theme', target);
			}
		} catch {
			// ignore
		}
		const wantDark =
			target === 'dark' ||
			(target === 'system' &&
				typeof window.matchMedia === 'function' &&
				window.matchMedia('(prefers-color-scheme: dark)').matches);
		const root = document.documentElement;
		root.classList.add('eemts-theme-switching');
		if (wantDark) {
			root.setAttribute('data-eemts-theme', 'dark');
		} else {
			root.removeAttribute('data-eemts-theme');
		}
		document.querySelector('meta[name="theme-color"]')?.setAttribute('content', wantDark ? '#0b1120' : '#003595');
		void root.offsetHeight;
		const finish = () => root.classList.remove('eemts-theme-switching');
		if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(finish);
		else finish();
		window.dispatchEvent(new CustomEvent('eemts:theme-changed', { detail: { theme: wantDark ? 'dark' : 'light', mode: target } }));
	};

	const handleSavePreferences = async () => {
		setSavingPrefs(true);
		try {
			await apiPost('/user/preferences', {
				landingScopeMode,
				notifyMilestones,
				notifyDigest,
				pushMilestones,
				pushRestocks,
				pushOverdue,
				pushWeeklyDigest,
			});
			window.EEMTS_UI?.toast(tr('Workspace & notification preferences saved.'), 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Failed to save preferences.'), 'danger');
		} finally {
			setSavingPrefs(false);
		}
	};

	const handleEnablePush = async () => {
		setPushBusy(true);
		setPushError('');
		setPushTestStatus(null);
		try {
			const res = await subscribeDevicePush(navigator.platform || 'Browser Device');
			setPushSubscribed(true);
			setPushSubCount(Number(res.subscriptionCount || 1));
			window.EEMTS_UI?.toast(tr('Browser push alerts enabled on this device.'), 'success');
		} catch (err) {
			setPushError(err instanceof Error ? err.message : tr('Unable to enable push notifications.'));
		} finally {
			setPushBusy(false);
		}
	};

	const handleDisablePush = async () => {
		setPushBusy(true);
		setPushError('');
		setPushTestStatus(null);
		try {
			const res = await unsubscribeDevicePush();
			setPushSubscribed(false);
			setPushSubCount(Number(res.subscriptionCount || 0));
			window.EEMTS_UI?.toast(tr('Browser push alerts disabled on this device.'), 'primary');
		} catch (err) {
			setPushError(err instanceof Error ? err.message : tr('Unable to disable push notifications.'));
		} finally {
			setPushBusy(false);
		}
	};

	const handleSendTestPush = async () => {
		setTestingPush(true);
		setPushError('');
		setPushTestStatus(null);
		try {
			const res = await sendTestPush();
			const sent = typeof res?.sent === 'number' ? res.sent : null;
			const failed = typeof res?.failed === 'number' ? res.failed : 0;
			if (sent !== null) {
				if (sent > 0 && failed === 0) {
					setPushTestStatus({ tone: 'success', message: `${tr('Test notification sent')} (${sent} ${tr('delivered')}).` });
				} else if (sent > 0 && failed > 0) {
					setPushTestStatus({ tone: 'warning', message: `${tr('Test notification partially sent')} (${sent} ${tr('sent')}, ${failed} ${tr('failed')}).` });
				} else if (failed > 0) {
					setPushTestStatus({ tone: 'danger', message: `${tr('Test notification failed')} (${failed} ${tr('failed')}).` });
				} else {
					setPushTestStatus({ tone: 'warning', message: tr('No active push subscriptions found for your account.') });
				}
			} else {
				setPushTestStatus({ tone: 'success', message: tr('Test notification sent.') });
			}
			window.EEMTS_UI?.toast(tr('Test push notification dispatched.'), 'success');
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : tr('Failed to send test notification.');
			setPushTestStatus({ tone: 'danger', message: msg });
		} finally {
			setTestingPush(false);
		}
	};

	const handleSyncOffline = async () => {
		setSyncingQueue(true);
		try {
			const legacy = getLegacy();
			const summary = window.EEMTS_Offline?.flushQueue
				? await window.EEMTS_Offline.flushQueue(
						(endpoint, payload) => legacy.apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
						() => void legacy.refreshWorkspace(),
					)
				: null;
			if (summary?.offline && !summary.synced) {
				window.EEMTS_UI?.toast(tr('You are offline. Queued items stay on this device and sync when the connection returns.'), 'warning');
			} else if (!summary || (!summary.synced && !summary.refused && !summary.failed && !summary.pausedForAuth)) {
				window.EEMTS_UI?.toast(tr('Nothing is waiting to sync.'), 'success');
			}
		} finally {
			setSyncingQueue(false);
		}
	};

	const fullDisplayName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ') || String(context?.name || 'EE Leader');
	const fallbackInitials =
		(firstName[0] || '') + (lastName[0] || '') ||
		document.getElementById('eemts-avatar-initials')?.textContent?.trim() ||
		'EE';

	const qrSvg =
		totpSetup?.otpauthUri && window.EEMTS_UI?.renderQrCodeSvg
			? window.EEMTS_UI.renderQrCodeSvg(totpSetup.otpauthUri, 168)
			: '';

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tab === 'settings' ? tr('Settings & Security') : tr('My Profile')}
			size="lg"
			actions={
				<div className="tw-flex tw-justify-between tw-items-center tw-w-full tw-gap-2 tw-flex-wrap">
					<button
						type="button"
						className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-text-eemts-danger tw-inline-flex tw-items-center tw-gap-1"
						onClick={() => {
							onClose();
							onOpenBugReport();
						}}
					>
						<Icon name="bug" className="eemts-icon-xs" /> {tr('Report a Bug')}
					</button>
					<div className="tw-flex tw-gap-2">
						<Button variant="outline" size="sm" onClick={onClose}>
							{tr('Close')}
						</Button>
						{tab === 'profile' && (
							<Button variant="primary" size="sm" type="submit" form="eemts-rx-profile-form" disabled={savingProfile}>
								{savingProfile ? tr('Saving...') : tr('Save Profile')}
							</Button>
						)}
					</div>
				</div>
			}
		>
			{/* Unified Segmented Tab Bar */}
			<div className="eemts-profile-tabs-bar">
				<Segmented
					mode="tabs"
					label={tr('My Profile Sections')}
					value={tab}
					onChange={setTab}
					options={[
						{
							value: 'profile',
							label: (
								<>
									<Icon name="user" className="eemts-icon-xs" /> <span>{tr('Profile')}</span>
								</>
							),
						},
						{
							value: 'settings',
							label: (
								<>
									<Icon name="settings" className="eemts-icon-xs" /> <span>{tr('Settings')}</span>
								</>
							),
						},
					]}
				/>
			</div>

			{loading && !firstName && !email ? (
				<div className="tw-p-2" aria-busy="true">
					<div className="eemts-skel tw-mb-4" style={{ height: 96, width: '100%', borderRadius: 16 }} />
					<div className="eemts-skel eemts-skel-lg tw-mb-3" style={{ width: '40%' }} />
					<div className="eemts-skel tw-mb-2" style={{ height: 42, width: '100%' }} />
					<div className="eemts-skel" style={{ height: 42, width: '100%' }} />
				</div>
			) : tab === 'profile' ? (
				<form id="eemts-rx-profile-form" className="tw-flex tw-flex-col tw-gap-4" onSubmit={(e) => void handleSaveProfile(e)} noValidate>
					{/* Executive Identity Hero */}
					<div className="eemts-profile-hero">
						<div className="eemts-profile-avatar-shell">
							<div className="eemts-profile-avatar-wrap eemts-profile-avatar-lg">
								{avatarPreview ? (
									<img src={avatarPreview} alt="Profile Photo" />
								) : (
									<span>{fallbackInitials.toUpperCase()}</span>
								)}
							</div>
							<label
								className="eemts-profile-avatar-cam"
								htmlFor={ids.avatar}
								title={tr('Upload Profile Photo')}
								aria-label={tr('Upload Profile Photo')}
							>
								<Icon name="camera" className="eemts-icon-xs" />
							</label>
							<input
								type="file"
								id={ids.avatar}
								className="tw-hidden"
								accept="image/jpeg,image/png,image/webp,image/gif"
								onChange={(e) => void handleAvatarChange(e)}
							/>
						</div>
						<div className="eemts-profile-hero-info">
							<div className="eemts-profile-hero-name">{fullDisplayName}</div>
							<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mt-1">
								{role && <span className="eemts-badge-blue">{role}</span>}
								{nation && <span className="eemts-soft-badge">{nation}</span>}
							</div>
							{email && (
								<div className="eemts-profile-hero-email tw-mt-2">
									<Icon name="userCircle" className="eemts-icon-xs tw-shrink-0" />
									<span className="tw-truncate">{email}</span>
								</div>
							)}
						</div>
						<div className="eemts-profile-hero-action">
							<label className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-cursor-pointer" htmlFor={ids.avatar}>
								<Icon name="camera" className="eemts-icon-xs tw-me-1" /> {tr('Change Photo')}
							</label>
							<div className="eemts-profile-hero-hint">{tr('Auto-compressed for fast upload')}</div>
						</div>
					</div>

					{/* Personal & Contact Form */}
					<div className="eemts-profile-card">
						<div className="eemts-profile-card-head">
							<span className="eemts-profile-card-icon">
								<Icon name="user" className="eemts-icon-sm" />
							</span>
							<div>
								<div className="eemts-profile-card-title">{tr('Personal & Contact Details')}</div>
								<div className="eemts-profile-card-sub">{tr('Keep your ministry profile and phone contact up to date.')}</div>
							</div>
						</div>

						<div className="tw-grid tw-grid-cols-12 tw-gap-4">
							<div className="tw-col-span-12 sm:tw-col-span-6">
								<Label htmlFor={ids.first}>{tr('First Name *')}</Label>
								<input
									id={ids.first}
									type="text"
									className={controlClass('input')}
									value={firstName}
									onChange={(e) => {
										setFirstName(e.target.value);
										if (firstErr) setFirstErr('');
									}}
									aria-invalid={Boolean(firstErr)}
									aria-describedby={firstErr ? ids.firstErr : undefined}
									disabled={savingProfile}
									required
								/>
								<FieldError id={ids.firstErr}>{firstErr}</FieldError>
							</div>
							<div className="tw-col-span-12 sm:tw-col-span-6">
								<Label htmlFor={ids.last}>{tr('Last Name *')}</Label>
								<input
									id={ids.last}
									type="text"
									className={controlClass('input')}
									value={lastName}
									onChange={(e) => {
										setLastName(e.target.value);
										if (lastErr) setLastErr('');
									}}
									aria-invalid={Boolean(lastErr)}
									aria-describedby={lastErr ? ids.lastErr : undefined}
									disabled={savingProfile}
									required
								/>
								<FieldError id={ids.lastErr}>{lastErr}</FieldError>
							</div>
							<div className="tw-col-span-12">
								<Label htmlFor={ids.nation}>{tr('Nation')}</Label>
								<select
									id={ids.nation}
									className={controlClass('select')}
									value={nation}
									onChange={(e) => setNation(e.target.value)}
									disabled={savingProfile}
								>
									<option value="">{`— ${tr('Select Nation')} —`}</option>
									{worldNations.map((n) => (
										<option key={n.name} value={n.name}>
											{`${flagPrefix(n.flag)}${n.name}`}
										</option>
									))}
								</select>
							</div>
							<div className="tw-col-span-12 sm:tw-col-span-5">
								<Label htmlFor={ids.dial}>{tr('Country Code')}</Label>
								<select
									id={ids.dial}
									className={controlClass('select')}
									value={phoneCountryCode}
									autoComplete="tel-country-code"
									onChange={(e) => setPhoneCountryCode(e.target.value)}
									disabled={savingProfile}
								>
									{worldNations.length ? (
										worldNations.map((n) => (
											<option key={`${n.iso2}-${n.dial}`} value={n.dial}>
												{`${flagPrefix(n.flag)}${n.dial} (${n.iso2})`}
											</option>
										))
									) : (
										<option value={phoneCountryCode}>{phoneCountryCode}</option>
									)}
								</select>
							</div>
							<div className="tw-col-span-12 sm:tw-col-span-7">
								<Label htmlFor={ids.phone}>{tr('Phone Number')}</Label>
								<input
									id={ids.phone}
									type="tel"
									inputMode="tel"
									autoComplete="tel-national"
									className={controlClass('input')}
									placeholder="700 123 456"
									value={phoneNumber}
									onChange={(e) => setPhoneNumber(e.target.value)}
									disabled={savingProfile}
								/>
							</div>
						</div>
					</div>
				</form>
			) : (
				<div className="tw-flex tw-flex-col tw-gap-4">
					{/* 1. Change 4-Digit Login PIN */}
					<div className="eemts-profile-card">
						<div className="eemts-profile-card-head">
							<span className="eemts-profile-card-icon">
								<Icon name="shieldCheck" className="eemts-icon-sm" />
							</span>
							<div>
								<div className="eemts-profile-card-title">{tr('4-Digit Login PIN')}</div>
								<div className="eemts-profile-card-sub">{tr('Update your personal 4-digit PIN used on every sign-in.')}</div>
							</div>
						</div>
						<div className="tw-grid tw-grid-cols-12 tw-gap-3 tw-items-end">
							<div className="tw-col-span-6 sm:tw-col-span-4">
								<Label htmlFor={ids.curPin}>{tr('Current PIN')}</Label>
								<input
									id={ids.curPin}
									type="password"
									className={controlClass('input', true, 'tw-text-center eemts-tabular')}
									maxLength={4}
									inputMode="numeric"
									placeholder="••••"
									value={curPin}
									onChange={(e) => setCurPin(e.target.value)}
									disabled={savingPin}
								/>
							</div>
							<div className="tw-col-span-6 sm:tw-col-span-4">
								<Label htmlFor={ids.newPin}>{tr('New 4-Digit PIN')}</Label>
								<input
									id={ids.newPin}
									type="password"
									className={controlClass('input', true, 'tw-text-center eemts-tabular')}
									maxLength={4}
									inputMode="numeric"
									placeholder="••••"
									value={newPin}
									onChange={(e) => setNewPin(e.target.value)}
									disabled={savingPin}
								/>
							</div>
							<div className="tw-col-span-12 sm:tw-col-span-4">
								<Button variant="primary" size="sm" className="tw-w-full" disabled={savingPin} onClick={() => void handleUpdatePin()}>
									{savingPin ? tr('Updating...') : tr('Update PIN')}
								</Button>
							</div>
						</div>
					</div>

					{/* 2. Fingerprint & Face ID Passkeys */}
					<div className="eemts-profile-card">
						<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-3 tw-mb-3">
							<div className="eemts-profile-card-head tw-mb-0">
								<span className="eemts-profile-card-icon">
									<Icon name="fingerprint" className="eemts-icon-sm" />
								</span>
								<div>
									<div className="eemts-profile-card-title tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
										<span>{tr('Fingerprint & Face ID (Biometric Passkeys)')}</span>
										{passkeys.length > 0 && <span className="eemts-badge-green-soft eemts-tabular">{passkeys.length} {tr('Enrolled')}</span>}
									</div>
									<div className="eemts-profile-card-sub">
										{tr('Enable touch/face sign-in on supported phones, tablets, and laptops.')}
									</div>
								</div>
							</div>
							<Button variant="outline" size="sm" onClick={() => void handleAddPasskey()}>
								<Icon name="fingerprint" className="eemts-icon-xs eemts-text-blue" /> {tr('Enable on This Device')}
							</Button>
						</div>
						{passkeys.length > 0 ? (
							<div className="tw-flex tw-flex-col tw-gap-2">
								{passkeys.map((pk) => (
									<div key={pk.id} className="eemts-profile-device-row">
										<div className="tw-flex tw-items-center tw-gap-2 tw-min-w-0">
											<Icon name="smartphone" className="eemts-icon-xs tw-text-eemts-muted-text tw-shrink-0" />
											<span className="eemts-ui-small tw-truncate">
												<strong>{pk.deviceLabel}</strong>
												{pk.createdAt ? (
													<span className="tw-text-eemts-muted-text">{` · ${tr('Added')} ${String(pk.createdAt).slice(0, 10)}`}</span>
												) : null}
											</span>
										</div>
										<Button variant="danger-outline" size="sm" onClick={() => void handleRevokePasskey(pk.id)}>
											{tr('Revoke')}
										</Button>
									</div>
								))}
							</div>
						) : (
							<div className="eemts-profile-empty-note">{tr('No biometric devices enrolled on this account yet.')}</div>
						)}
					</div>

					{/* 3. Two-Factor Authenticator App (2FA) */}
					<div className="eemts-profile-card">
						<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-3">
							<div className="eemts-profile-card-head tw-mb-0">
								<span className={`eemts-profile-card-icon${totpEnabled ? ' is-green' : ''}`}>
									<Icon name="shieldCheck" className="eemts-icon-sm" />
								</span>
								<div>
									<div className="eemts-profile-card-title tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
										<span>{tr('Two-Factor Authenticator App (2FA)')}</span>
										<span className={totpEnabled ? 'eemts-badge-green-soft' : 'eemts-soft-badge'}>{totpEnabled ? tr('Active') : tr('Off')}</span>
										{mfaRequired && <span className="eemts-badge-blue">{tr('Required for your role')}</span>}
									</div>
									<div className="eemts-profile-card-sub">
										{tr('Compatible with Google Authenticator, Microsoft Authenticator, and 1Password.')}
									</div>
								</div>
							</div>
							<div className="tw-flex tw-gap-2 tw-flex-wrap">
								<Button variant="outline" size="sm" disabled={totpBusy} onClick={() => void handleStartTotp()}>
									{tr('Configure 2FA')}
								</Button>
								{totpEnabled && !mfaRequired && (
									<Button variant="danger-outline" size="sm" disabled={totpBusy} onClick={() => setDisableOpen((v) => !v)}>
										{tr('Disable 2FA')}
									</Button>
								)}
							</div>
						</div>

						{totpSetup && (
							<div className="eemts-profile-subpanel tw-mt-4">
								<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-center">
									{qrSvg && (
										<div className="tw-col-span-12 sm:tw-col-span-4 tw-text-center">
											<div
												className="tw-inline-flex tw-p-2 tw-rounded-eemts-pill tw-bg-eemts-surface tw-border tw-border-solid tw-border-eemts-border"
												dangerouslySetInnerHTML={{ __html: qrSvg }}
											/>
											<div className="tw-text-eemts-muted-text tw-mt-1 tw-text-fs-xs">
												{tr('Scan with Authenticator App')}
											</div>
										</div>
									)}
									<div className={qrSvg ? 'tw-col-span-12 sm:tw-col-span-8' : 'tw-col-span-12'}>
										<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text tw-mb-1">
											{tr('1. Scan QR Code or Copy Setup Key:')}
										</div>
										<div className="tw-flex tw-items-center tw-gap-2 tw-mb-3">
											<code
												className="tw-font-semibold eemts-tabular tw-text-eemts-text tw-px-2 tw-py-1 tw-rounded-eemts-seg tw-bg-eemts-surface tw-border tw-border-solid tw-border-eemts-border tw-grow tw-text-fs-sm"
												style={{ letterSpacing: '0.1em', wordBreak: 'break-all' }}
											>
												{totpSetup.secret}
											</code>
											<Button variant="outline" size="sm" onClick={() => void handleCopySecret()}>
												{tr('Copy')}
											</Button>
										</div>
										<Label htmlFor={ids.totpCode}>{tr('2. Enter the 6-digit verification code to activate:')}</Label>
										<div className="tw-flex tw-gap-2">
											<input
												id={ids.totpCode}
												type="text"
												className={controlClass('input', true, 'eemts-tabular')}
												maxLength={6}
												inputMode="numeric"
												placeholder="000000"
												value={totpCode}
												onChange={(e) => setTotpCode(e.target.value)}
												disabled={totpBusy}
											/>
											<Button variant="primary" size="sm" disabled={totpBusy} onClick={() => void handleConfirmTotp()}>
												{tr('Verify & Activate')}
											</Button>
										</div>
									</div>
								</div>
							</div>
						)}

						{backupCodes.length > 0 && (
							<Alert tone="warning" className="tw-mt-4 tw-mb-0">
								<div className="tw-font-semibold eemts-ui-small tw-mb-1">{tr('Save Your Single-Use Backup Recovery Codes')}</div>
								<div className="eemts-ui-small tw-mb-2">
									{tr('Store these 8 codes safely. Each code can sign you in once if you lose access to your authenticator app.')}
								</div>
								<div className="tw-grid tw-grid-cols-12 tw-gap-2 eemts-tabular eemts-ui-small tw-font-semibold">
									{backupCodes.map((c) => (
										<div key={c} className="tw-col-span-6 sm:tw-col-span-3">
											<div className="tw-px-2 tw-py-1 tw-rounded-eemts-seg tw-bg-eemts-surface tw-border tw-border-solid tw-border-eemts-border tw-text-center">
												{c}
											</div>
										</div>
									))}
								</div>
							</Alert>
						)}

						{disableOpen && (
							<div className="eemts-profile-subpanel tw-mt-4">
								<Label htmlFor={ids.disablePin}>{tr('Enter your current 4-digit Login PIN to disable 2FA:')}</Label>
								<div className="tw-flex tw-gap-2">
									<input
										id={ids.disablePin}
										type="password"
										className={controlClass('input', true, 'eemts-tabular')}
										maxLength={4}
										inputMode="numeric"
										placeholder="••••"
										value={disablePin}
										onChange={(e) => setDisablePin(e.target.value)}
										disabled={totpBusy}
									/>
									<Button variant="danger" size="sm" disabled={totpBusy} onClick={() => void handleDisableTotp()}>
										{tr('Confirm Disable')}
									</Button>
								</div>
							</div>
						)}
					</div>

					{/* 4. Workspace & Display Preferences */}
					<div className="eemts-profile-card">
						<div className="eemts-profile-card-head">
							<span className="eemts-profile-card-icon">
								<Icon name="sun" className="eemts-icon-sm" />
							</span>
							<div>
								<div className="eemts-profile-card-title">{tr('Workspace & Display')}</div>
								<div className="eemts-profile-card-sub">{tr('Choose your default ministry view and preferred theme.')}</div>
							</div>
						</div>
						<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-end">
							<div className="tw-col-span-12 md:tw-col-span-6">
								<Label htmlFor={ids.landing}>{tr('Default Landing Scope')}</Label>
								<select
									id={ids.landing}
									className={controlClass('select', true)}
									value={landingScopeMode}
									onChange={(e) => setLandingScopeMode(e.target.value)}
								>
									<option value="remember">{tr('Remember Last Selected Jurisdiction')}</option>
									<option value="highest">{tr('Always Open at Highest Assigned Jurisdiction')}</option>
								</select>
							</div>
							<div className="tw-col-span-12 md:tw-col-span-6">
								<div id={ids.themeLbl} className="eemts-ui-label">
									{tr('Appearance Theme')}
								</div>
								<Segmented
									label={tr('Appearance Theme')}
									value={themePref}
									onChange={handleThemeSwitch}
									className="tw-w-full eemts-profile-theme-seg"
									options={[
										{ value: 'light', label: tr('Light Mode') },
										{ value: 'dark', label: tr('Dark Mode') },
										{ value: 'system', label: tr('System') },
									]}
								/>
							</div>
						</div>
					</div>

					{/* 5. Alerts & Browser Push */}
					<div className="eemts-profile-card">
						<div className="eemts-profile-card-head">
							<span className="eemts-profile-card-icon">
								<Icon name="bell" className="eemts-icon-sm" />
							</span>
							<div>
								<div className="eemts-profile-card-title">{tr('Alerts & Browser Push')}</div>
								<div className="eemts-profile-card-sub">{tr('Manage automated email briefings, push triggers, and queued offline records.')}</div>
							</div>
						</div>
						<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-4">
							<label className="eemts-profile-toggle-row">
								<input
									type="checkbox"
									className="eemts-ui-check"
									checked={notifyMilestones}
									onChange={(e) => setNotifyMilestones(e.target.checked)}
								/>
								<span>{tr('Receive instant Story & Milestone completion alerts')}</span>
							</label>
							<label className="eemts-profile-toggle-row">
								<input
									type="checkbox"
									className="eemts-ui-check"
									checked={notifyDigest}
									onChange={(e) => setNotifyDigest(e.target.checked)}
								/>
								<span>{tr('Receive Monday Weekly Operational Briefing')}</span>
							</label>
						</div>
						<div className="tw-pt-3 tw-mb-4 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border">
							<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-2">
								<div>
									<div className="tw-font-semibold tw-text-eemts-text">{tr('Browser Push Alerts')}</div>
									<div className="eemts-ui-small tw-text-eemts-muted-text">
										{!pushSupported
											? tr('Push alerts are not supported in this browser.')
											: !pushAvailable
												? tr('Push server keys unavailable on this host.')
												: pushSubscribed
													? `${tr('Active on this device')} (${pushSubCount} ${tr('registered')})`
													: tr('Receive instant milestone & story alerts when offline or in another tab.')}
									</div>
								</div>
								<div className="tw-flex tw-flex-wrap tw-gap-2">
									<Button
										variant="outline"
										size="sm"
										disabled={pushBusy || testingPush || !pushSupported || !pushAvailable || !pushSubscribed}
										onClick={() => void handleSendTestPush()}
									>
										{testingPush ? tr('Sending...') : tr('Send test notification')}
									</Button>
									{pushSupported && pushAvailable ? (
										pushSubscribed ? (
											<Button variant="outline" size="sm" disabled={pushBusy || testingPush} onClick={() => void handleDisablePush()}>
												{tr('Disable Push')}
											</Button>
										) : (
											<Button variant="primary" size="sm" disabled={pushBusy || testingPush} onClick={() => void handleEnablePush()}>
												{pushBusy ? tr('Enabling...') : tr('Enable Browser Push')}
											</Button>
										)
									) : null}
								</div>
							</div>
							{pushError ? (
								<Alert tone="danger" className="tw-py-2 tw-px-3 tw-mt-2 tw-mb-0 eemts-ui-small">
									{pushError}
								</Alert>
							) : null}
							{pushTestStatus ? (
								<Alert
									tone={pushTestStatus.tone}
									role={pushTestStatus.tone === 'success' ? 'status' : 'alert'}
									className="tw-py-2 tw-px-3 tw-mt-2 tw-mb-0 eemts-ui-small"
								>
									{pushTestStatus.message}
								</Alert>
							) : null}
							<div className="tw-flex tw-flex-col tw-gap-2 tw-mt-3">
								<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text">
									{tr('Push Notification Triggers')}
								</div>
								<label className="eemts-profile-toggle-row">
									<input
										type="checkbox"
										className="eemts-ui-check"
										checked={pushMilestones}
										onChange={(e) => setPushMilestones(e.target.checked)}
									/>
									<span>{tr('Milestone & graduation alerts')}</span>
								</label>
								<label className="eemts-profile-toggle-row">
									<input
										type="checkbox"
										className="eemts-ui-check"
										checked={pushRestocks}
										onChange={(e) => setPushRestocks(e.target.checked)}
									/>
									<span>{tr('Material restock requests & decisions')}</span>
								</label>
								<label className="eemts-profile-toggle-row">
									<input
										type="checkbox"
										className="eemts-ui-check"
										checked={pushOverdue}
										onChange={(e) => setPushOverdue(e.target.checked)}
									/>
									<span>{tr('Overdue classes alerts')}</span>
								</label>
								<label className="eemts-profile-toggle-row">
									<input
										type="checkbox"
										className="eemts-ui-check"
										checked={pushWeeklyDigest}
										onChange={(e) => setPushWeeklyDigest(e.target.checked)}
									/>
									<span>{tr('Weekly Monday digest')}</span>
								</label>
							</div>
						</div>
						<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-pt-3 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border">
							<Button variant="primary" size="sm" disabled={savingPrefs} onClick={() => void handleSavePreferences()}>
								{savingPrefs ? tr('Saving...') : tr('Save Preferences')}
							</Button>
							<Button variant="outline" size="sm" disabled={syncingQueue} onClick={() => void handleSyncOffline()}>
								<Icon name="refresh" className="eemts-icon-xs" /> {syncingQueue ? tr('Syncing...') : tr('Sync Offline Queue Now')}
							</Button>
						</div>
					</div>
				</div>
			)}
		</Modal>
	);
}
