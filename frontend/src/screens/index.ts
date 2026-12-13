import type { ComponentType } from 'react';
import { AdminScreen } from './AdminScreen';
import { AnalyticsScreen } from './AnalyticsScreen';
import { CalendarScreen } from './CalendarScreen';
import { ImplementationsScreen } from './ImplementationsScreen';
import { RestocksScreen } from './RestocksScreen';
import { StoriesScreen } from './StoriesScreen';
import { WorkshopsScreen } from './WorkshopsScreen';

/**
 * Screen ids. Each id maps to the legacy tab pane `#pane-<id>` in templates/portal-shell.php and must
 * match EEMTS\Frontend\ReactScreens::SCREENS in PHP (a Vitest test checks they stay in sync).
 */
export const SCREEN_IDS = ['analytics', 'workshops', 'implementations', 'calendar', 'restocks', 'stories', 'admin'] as const;
export type ScreenId = (typeof SCREEN_IDS)[number];

/**
 * Migrated screens. A screen is rendered only when it is listed here AND enabled for the page
 * (WP option `eemts_react_screens`, the `eemts_react_screens` filter, or `?eemts_react=<ids>`).
 * Until then the legacy markup in its pane keeps working unchanged.
 *
 * To migrate a screen: create screens/<Name>Screen.tsx, add it here, add tests, then enable it.
 * See frontend/README.md for the full checklist.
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
