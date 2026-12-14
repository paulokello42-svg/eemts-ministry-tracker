/**
 * Unified TypeScript portal runtime initializer.
 * Installs all 7 core portal services (UI/Auth, I18n, Offline Queue, Stories, Governance Hub, Modals, State)
 * synchronously inside the single ES-module bundle before React mounts, eliminating all 7 legacy <script> tags.
 */
import { initGovernanceRuntime } from './governance-hub';
import { initI18nRuntime } from './i18n';
import { initModalsRuntime } from './modals';
import { initOfflineRuntime } from './offline-queue';
import { bootPortal, initStateRuntime } from './state';
import { initStoriesRuntime } from './stories';
import { initUiRuntime } from './ui';

export { bootPortal, initStateRuntime, syncMobileNav, bindMobileNavSheets } from './state';
export { initGovernanceRuntime, createGovernanceRuntime } from './governance-hub';
export { initI18nRuntime, createI18nRuntime } from './i18n';
export { initModalsRuntime, createModalsRuntime } from './modals';
export { initOfflineRuntime, createOfflineRuntime } from './offline-queue';
export { initStoriesRuntime, createStoriesRuntime } from './stories';
export { initUiRuntime, createUiRuntime } from './ui';

export function initPortalRuntime(force = false): void {
	initUiRuntime(force);
	initI18nRuntime(force);
	initOfflineRuntime(force);
	initStoriesRuntime(force);
	initGovernanceRuntime(force);
	initModalsRuntime(force);
	initStateRuntime(force);
}
