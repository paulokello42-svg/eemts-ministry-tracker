import { lazy, type ComponentType } from 'react';

/**
 * Screen ids. Each id maps to the legacy tab pane `#pane-<id>` in templates/portal-shell.php and must
 * match EEMTS\Frontend\ReactScreens::SCREENS in PHP (a Vitest test checks they stay in sync).
 */
export const SCREEN_IDS = ['analytics', 'workshops', 'implementations', 'calendar', 'restocks', 'stories', 'admin'] as const;
export type ScreenId = (typeof SCREEN_IDS)[number];

const AnalyticsScreen = lazy(() => import('./AnalyticsScreen').then((m) => ({ default: m.AnalyticsScreen })));
const WorkshopsScreen = lazy(() => import('./WorkshopsScreen').then((m) => ({ default: m.WorkshopsScreen })));
const ImplementationsScreen = lazy(() => import('./ImplementationsScreen').then((m) => ({ default: m.ImplementationsScreen })));
const CalendarScreen = lazy(() => import('./CalendarScreen').then((m) => ({ default: m.CalendarScreen })));
const AdminScreen = lazy(() => import('./AdminScreen').then((m) => ({ default: m.AdminScreen })));
const RestocksScreen = lazy(() => import('./RestocksScreen').then((m) => ({ default: m.RestocksScreen })));
const StoriesScreen = lazy(() => import('./StoriesScreen').then((m) => ({ default: m.StoriesScreen })));

/**
 * Migrated screens. Each screen is code-split into its own ES module chunk and loaded on demand
 * when its tab pane opens (via LazyPaneGate + Suspense in mount.tsx).
 */
export const SCREENS: Partial<Record<ScreenId, ComponentType>> = {
	analytics: AnalyticsScreen,
	workshops: WorkshopsScreen,
	implementations: ImplementationsScreen,
	calendar: CalendarScreen,
	admin: AdminScreen,
	restocks: RestocksScreen,
	stories: StoriesScreen,
};
