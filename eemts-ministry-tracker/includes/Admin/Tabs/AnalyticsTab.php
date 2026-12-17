<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;
use EEMTS\Api\StoryExportKeyManager;
use EEMTS\Geography\WorldNations;
use EEMTS\Logging\SystemLogger;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "System Analytics" tab inside WP Admin -> EEMTS.
 */
class AnalyticsTab {

	public static function render(
		string $webhook_secret_placeholder,
		string $bi_key_saved,
		string $bi_key_placeholder
	): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin analytics filter query parameters.
		$sa_days    = isset( $_GET['sa_days'] ) ? absint( wp_unslash( $_GET['sa_days'] ) ) : 30;
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin analytics filter query parameters.
		$sa_country = isset( $_GET['sa_country'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['sa_country'] ) ) : '';
		$sa         = SystemLogger::get_analytics_report( $sa_days, $sa_country );
		$sa_days    = (int) $sa['days'];
		$pwa_pct    = (int) $sa['uniqueSessions'] > 0
			? (int) round( ( (int) $sa['pwaSessions'] / (int) $sa['uniqueSessions'] ) * 100 )
			: 0;
		$avg_actions_per_session = (int) $sa['uniqueSessions'] > 0
			? round( ( (int) $sa['totalEvents'] / (int) $sa['uniqueSessions'] ), 1 )
			: 0;
		$active_countries_cnt = count( array_filter( (array) $sa['byCountry'], static fn( $c ) => ( $c['geo_country'] ?? '' ) !== '' && ( $c['geo_country'] ?? '' ) !== 'Global / Unspecified' ) );

		$recent_filtered = (array) $sa['recentSessions'];
		if ( '' !== $sa_country ) {
			$recent_filtered = array_values( array_filter( $recent_filtered, static fn( $r ) => strcasecmp( (string) ( $r['geo_country'] ?? '' ), $sa_country ) === 0 ) );
		}

		$chart_payload = [
			'trendLabels' => array_map( static fn( $r ) => substr( (string) $r['day_date'], 5 ), (array) $sa['dailyTrend'] ),
			'trendEvents' => array_map( static fn( $r ) => (int) $r['events_cnt'], (array) $sa['dailyTrend'] ),
			'trendUsers'  => array_map( static fn( $r ) => (int) $r['users_cnt'], (array) $sa['dailyTrend'] ),
			'devLabels'   => array_map( static fn( $r ) => (string) $r['device_type'], (array) $sa['byDevice'] ),
			'devValues'   => array_map( static fn( $r ) => (int) $r['events_cnt'], (array) $sa['byDevice'] ),
			'geoLabels'   => array_map( static fn( $r ) => (string) $r['geo_country'], array_slice( (array) $sa['byCountry'], 0, 10 ) ),
			'geoEvents'   => array_map( static fn( $r ) => (int) $r['events_cnt'], array_slice( (array) $sa['byCountry'], 0, 10 ) ),
			'geoUsers'    => array_map( static fn( $r ) => (int) $r['users_cnt'], array_slice( (array) $sa['byCountry'], 0, 10 ) ),
			'featLabels'  => array_map( static fn( $r ) => (string) $r['event_target'], array_slice( (array) $sa['byTarget'], 0, 8 ) ),
			'featValues'  => array_map( static fn( $r ) => (int) $r['events_cnt'], array_slice( (array) $sa['byTarget'], 0, 8 ) ),
		];
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">System Analytics</h2>
				<p class="eemts-adm-page-desc">Self-hosted portal usage telemetry, multi-source geo-location by country, and device access breakdown.</p>
			</div>
			<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
				<div class="eemts-adm-seg-bar" role="group" aria-label="Analytics Timeframe">
					<?php foreach ( [ 1 => '24h', 7 => '7 Days', 30 => '30 Days', 90 => '90 Days' ] as $d_opt => $d_lbl ) :
						$d_url = admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&sa_days=' . $d_opt . ( '' !== $sa_country ? '&sa_country=' . rawurlencode( $sa_country ) : '' ) );
						$d_cls = ( $sa_days === $d_opt ) ? 'eemts-adm-seg-btn is-active' : 'eemts-adm-seg-btn';
					?>
						<a href="<?php echo esc_url( $d_url ); ?>" class="<?php echo esc_attr( $d_cls ); ?>"><?php echo esc_html( $d_lbl ); ?></a>
					<?php endforeach; ?>
				</div>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_recompute_geo">
					<input type="hidden" name="sa_days" value="<?php echo esc_attr( (string) $sa_days ); ?>">
					<?php wp_nonce_field( 'eemts_recompute_geo_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" title="Resolve any unmapped geo-location entries from browser timezones and leader profiles">
						<?php AdminMenu::the_icon( 'globe', 'eemts-adm-icon-xs' ); ?>
						<span>Re-Resolve Geo</span>
					</button>
				</form>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_export_analytics_csv">
					<input type="hidden" name="sa_days" value="<?php echo esc_attr( (string) $sa_days ); ?>">
					<?php wp_nonce_field( 'eemts_export_analytics_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
						<?php AdminMenu::the_icon( 'download', 'eemts-adm-icon-xs' ); ?>
						<span>Export CSV</span>
					</button>
				</form>
			</div>
		</div>

		<?php if ( '' !== $sa_country ) : ?>
			<div class="eemts-adm-alert eemts-adm-alert-success" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
				<span>Filtering recent session stream by country: <strong><?php echo esc_html( $sa_country ); ?></strong></span>
				<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&sa_days=' . $sa_days ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Show All Countries</a>
			</div>
		<?php endif; ?>

		<!-- 4 EXECUTIVE ANALYTICS KPIs -->
		<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'users', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( $sa_days . 'd Window' ); ?></span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['uniqueUsers'] ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Active Leaders</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'globe', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Geo Active</span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $active_countries_cnt ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Countries Reached</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'mouse-pointer-click', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-neutral eemts-adm-num"><?php echo esc_html( $avg_actions_per_session . ' / session' ); ?></span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['totalEvents'] ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Portal Views &amp; Actions</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'smartphone', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue eemts-adm-num"><?php echo esc_html( $pwa_pct . '% Share' ); ?></span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['pwaSessions'] ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Installed App (PWA) Sessions</div>
			</div>
		</div>

		<!-- ROW 1: PORTAL ACTIVITY TRAJECTORY (67%) + DEVICE ACCESS RING (33%) -->
		<div class="eemts-adm-grid-70-30" style="margin-bottom:20px;">
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head">
					<div>
						<h3 class="eemts-adm-card-title">Portal Activity &amp; Leader Trajectory</h3>
						<p class="eemts-adm-card-sub">Daily portal views &amp; actions compared with active authenticated leaders</p>
					</div>
					<div style="display:flex;align-items:center;gap:12px;font-size:12px;color:var(--ee-muted);">
						<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:9px;height:9px;border-radius:50%;background:#003595;display:inline-block;"></span>Views &amp; Actions</span>
						<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:9px;height:9px;border-radius:50%;background:#81a7a1;display:inline-block;"></span>Active Leaders</span>
					</div>
				</div>
				<div class="eemts-adm-chart-box" style="height:250px;">
					<canvas id="eemtsAdminTrajectoryChart"></canvas>
				</div>
			</div>

			<div class="eemts-adm-card" style="margin-bottom:0;display:flex;flex-direction:column;justify-content:space-between;">
				<div class="eemts-adm-card-head" style="margin-bottom:8px;">
					<div>
						<h3 class="eemts-adm-card-title">Device Access Mix</h3>
						<p class="eemts-adm-card-sub">Hardware form factors across sessions</p>
					</div>
				</div>
				<div class="eemts-adm-donut-wrap">
					<canvas id="eemtsAdminDeviceChart"></canvas>
					<div class="eemts-adm-donut-center" style="pointer-events:none;z-index:1;">
						<div class="eemts-adm-donut-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['totalEvents'] ) ); ?></div>
						<div class="eemts-adm-donut-lbl">Total Hits</div>
					</div>
				</div>
				<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ee-border);">
					<?php if ( empty( $sa['byDevice'] ) ) : ?>
						<div class="eemts-adm-muted" style="font-size:12.5px;text-align:center;">Awaiting first portal session</div>
					<?php else :
						$dev_colors = [ 'Desktop' => '#003595', 'Mobile' => '#4f87a9', 'Tablet' => '#81a7a1' ];
						$tot_d = max( 1, (int) $sa['totalEvents'] );
						foreach ( $sa['byDevice'] as $drow ) :
							$dt_nm = (string) $drow['device_type'];
							$dt_c  = (int) $drow['events_cnt'];
							$dt_p  = (int) round( ( $dt_c / $tot_d ) * 100 );
							$dot_c = $dev_colors[ $dt_nm ] ?? '#7b858b';
					?>
						<div class="eemts-adm-kv-line">
							<span style="display:inline-flex;align-items:center;gap:7px;"><span style="width:8px;height:8px;border-radius:50%;background:<?php echo esc_attr( $dot_c ); ?>;"></span><strong><?php echo esc_html( $dt_nm ); ?></strong></span>
							<span class="eemts-adm-num"><?php echo esc_html( $dt_p . '% (' . number_format_i18n( $dt_c ) . ')' ); ?></span>
						</div>
					<?php endforeach; endif; ?>
				</div>
			</div>
		</div>

		<!-- ROW 2: GEO-LOCATION DISTRIBUTION CHART + COUNTRY & TIMEZONE BREAKDOWN -->
		<div class="eemts-adm-grid-2" style="margin-bottom:20px;">
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head">
					<div>
						<h3 class="eemts-adm-card-title">Geo-Location Access by Country</h3>
						<p class="eemts-adm-card-sub">Resolved via CDN edge headers, client IANA timezone &amp; leader nation (zero IP storage)</p>
					</div>
				</div>
				<div class="eemts-adm-chart-box" style="height:240px;margin-bottom:14px;">
					<canvas id="eemtsAdminGeoChart"></canvas>
				</div>
				<?php if ( ! empty( $sa['byCountry'] ) ) : ?>
					<div style="border-top:1px solid var(--ee-border);padding-top:10px;">
						<?php foreach ( array_slice( $sa['byCountry'], 0, 8 ) as $crow ) :
							$c_name = (string) $crow['geo_country'];
							$c_fl   = WorldNations::get_flag( $c_name );
							$c_url  = admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&sa_days=' . $sa_days . '&sa_country=' . rawurlencode( $c_name ) );
						?>
							<div class="eemts-adm-kv-line">
								<a href="<?php echo esc_url( $c_url ); ?>" style="text-decoration:none;color:inherit;">
									<strong><?php echo esc_html( ( $c_fl ? $c_fl . ' ' : '' ) . $c_name ); ?></strong>
									<?php if ( ! empty( $crow['geo_region'] ) ) : ?> <span class="eemts-adm-muted">&middot; <?php echo esc_html( (string) $crow['geo_region'] ); ?></span><?php endif; ?>
								</a>
								<span class="eemts-adm-num"><strong><?php echo esc_html( number_format_i18n( (int) $crow['users_cnt'] ) ); ?></strong> leader(s) &middot; <?php echo esc_html( number_format_i18n( (int) $crow['events_cnt'] ) ); ?> views</span>
							</div>
						<?php endforeach; ?>
					</div>
				<?php endif; ?>
				<?php if ( ! empty( $sa['byTimezone'] ) ) : ?>
					<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ee-border);">
						<div class="eemts-adm-label" style="margin-bottom:6px;">Active Timezone Hubs</div>
						<div style="display:flex;flex-wrap:wrap;gap:6px;">
							<?php foreach ( $sa['byTimezone'] as $tz_row ) : ?>
								<span class="eemts-adm-pill eemts-adm-pill-neutral eemts-adm-num"><?php echo esc_html( $tz_row['geo_timezone'] . ' (' . $tz_row['events_cnt'] . ')' ); ?></span>
							<?php endforeach; ?>
						</div>
					</div>
				<?php endif; ?>
			</div>

			<!-- TOP FEATURES CHART + OS / BROWSER / PWA ACCESS -->
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head">
					<div>
						<h3 class="eemts-adm-card-title">Top Portal Views &amp; Platform Stack</h3>
						<p class="eemts-adm-card-sub">Most visited screens, operating systems, browsers &amp; PWA adoption</p>
					</div>
				</div>
				<div class="eemts-adm-chart-box" style="height:240px;margin-bottom:14px;">
					<canvas id="eemtsAdminFeaturesChart"></canvas>
				</div>
				<div class="eemts-adm-grid-2" style="padding-top:12px;border-top:1px solid var(--ee-border);">
					<div>
						<div class="eemts-adm-label" style="margin-bottom:6px;">Operating Systems</div>
						<?php if ( empty( $sa['byOs'] ) ) : ?>
							<div class="eemts-adm-muted" style="font-size:12px;">No OS data yet</div>
						<?php else : foreach ( $sa['byOs'] as $os_r ) : ?>
							<div class="eemts-adm-kv-line"><span><?php echo esc_html( (string) $os_r['os_name'] ); ?></span><strong class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $os_r['events_cnt'] ) ); ?></strong></div>
						<?php endforeach; endif; ?>
					</div>
					<div>
						<div class="eemts-adm-label" style="margin-bottom:6px;">Browsers &amp; App Mode</div>
						<?php if ( empty( $sa['byBrowser'] ) && empty( $sa['byAccessMode'] ) ) : ?>
							<div class="eemts-adm-muted" style="font-size:12px;">No browser data yet</div>
						<?php else : ?>
							<?php foreach ( $sa['byBrowser'] as $br_r ) : ?>
								<div class="eemts-adm-kv-line"><span><?php echo esc_html( (string) $br_r['browser_name'] ); ?></span><strong class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $br_r['events_cnt'] ) ); ?></strong></div>
							<?php endforeach; ?>
							<?php foreach ( $sa['byAccessMode'] as $am_r ) : ?>
								<div class="eemts-adm-kv-line"><span><?php echo esc_html( (string) $am_r['access_mode'] ); ?></span><strong class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $am_r['events_cnt'] ) ); ?></strong></div>
							<?php endforeach; ?>
						<?php endif; ?>
					</div>
				</div>
			</div>
		</div>

		<!-- ROW 3: ROLE ENGAGEMENT & RECENT ACCESS STREAM -->
		<div class="eemts-adm-grid-2" style="margin-bottom:20px;">
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head">
					<div>
						<h3 class="eemts-adm-card-title">Engagement by Leadership Role</h3>
						<p class="eemts-adm-card-sub">Active leaders and interaction volume per role</p>
					</div>
				</div>
				<?php if ( empty( $sa['byRole'] ) ) : ?>
					<div class="eemts-adm-empty">No role telemetry recorded yet.</div>
				<?php else : ?>
					<div class="eemts-adm-table-wrap">
						<table class="eemts-adm-table">
							<thead><tr><th>Role</th><th>Leaders</th><th>Views &amp; Actions</th></tr></thead>
							<tbody>
								<?php foreach ( $sa['byRole'] as $rl_r ) : ?>
									<tr>
										<td><strong><?php echo esc_html( (string) $rl_r['user_role'] ); ?></strong></td>
										<td class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $rl_r['users_cnt'] ) ); ?></td>
										<td class="eemts-adm-num"><strong><?php echo esc_html( number_format_i18n( (int) $rl_r['events_cnt'] ) ); ?></strong></td>
									</tr>
								<?php endforeach; ?>
							</tbody>
						</table>
					</div>
				<?php endif; ?>
				<?php if ( ! empty( $sa['byLocale'] ) ) : ?>
					<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ee-border);display:flex;flex-wrap:wrap;gap:6px;">
						<?php foreach ( $sa['byLocale'] as $lc_r ) : ?>
							<span class="eemts-adm-pill eemts-adm-pill-blue eemts-adm-num"><?php echo esc_html( strtoupper( (string) $lc_r['locale_code'] ) . ': ' . $lc_r['events_cnt'] ); ?></span>
						<?php endforeach; ?>
					</div>
				<?php endif; ?>
			</div>

			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head">
					<div>
						<h3 class="eemts-adm-card-title">Recent Access &amp; Device Stream</h3>
						<p class="eemts-adm-card-sub">Latest authenticated portal sessions</p>
					</div>
				</div>
				<?php if ( empty( $recent_filtered ) ) : ?>
					<div class="eemts-adm-empty">No recent sessions match this filter yet.</div>
				<?php else : ?>
					<div style="overflow-x:auto;">
						<table class="eemts-adm-table">
							<thead><tr><th>Time</th><th>Leader</th><th>View</th><th>Location</th><th>Device</th></tr></thead>
							<tbody>
								<?php foreach ( array_slice( $recent_filtered, 0, 10 ) as $rs_r ) :
									$loc_str = trim( ( $rs_r['geo_city'] ? $rs_r['geo_city'] . ', ' : '' ) . $rs_r['geo_country'] );
								?>
									<tr>
										<td class="eemts-adm-num" style="white-space:nowrap;font-size:12px;"><?php echo esc_html( substr( (string) $rs_r['event_at'], 5, 11 ) ); ?></td>
										<td><strong style="font-size:12.5px;"><?php echo esc_html( (string) $rs_r['user_email'] ); ?></strong><div class="eemts-adm-muted" style="font-size:11px;"><?php echo esc_html( (string) $rs_r['user_role'] ); ?></div></td>
										<td style="font-size:12.5px;"><?php echo esc_html( (string) $rs_r['event_target'] ); ?></td>
										<td style="font-size:12.5px;"><?php echo esc_html( $loc_str ); ?></td>
										<td><span class="eemts-adm-pill <?php echo 'Installed PWA' === $rs_r['access_mode'] ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'; ?>"><?php echo esc_html( (string) $rs_r['device_type'] ); ?></span></td>
									</tr>
								<?php endforeach; ?>
							</tbody>
						</table>
					</div>
				<?php endif; ?>
			</div>
		</div>

		<!-- ROW 4: OUTBOUND HMAC-SHA256 WEBHOOKS & READ-ONLY BI CONNECTOR -->
		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
				<div>
					<h3 class="eemts-adm-card-title">Enterprise BI Connector &amp; Outbound HMAC-SHA256 Webhooks</h3>
					<p class="eemts-adm-card-sub">Connect Power BI, Looker Studio, or external data warehouses via read-only REST JSON and signed webhook streams.</p>
				</div>
				<span class="eemts-adm-pill eemts-adm-pill-blue">REST v6.5.0</span>
			</div>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_bi_webhooks">
				<?php wp_nonce_field( 'eemts_save_bi_webhooks_nonce' ); ?>
				<div class="eemts-adm-grid-2" style="gap:14px;margin-bottom:14px;">
					<div>
						<label for="eemts-adm-f-webhook_url" class="eemts-adm-label">Outbound Webhook Endpoint URL (Optional)</label>
						<input id="eemts-adm-f-webhook_url" type="url" name="webhook_url" class="eemts-adm-input" value="<?php echo esc_attr( (string) get_option( 'eemts_outbound_webhook_url', '' ) ); ?>" placeholder="https://hooks.your-warehouse.org/eemts">
					</div>
					<div>
						<label for="eemts-adm-f-webhook_secret" class="eemts-adm-label">Webhook HMAC-SHA256 Signing Secret</label>
						<input id="eemts-adm-f-webhook_secret" type="password" name="webhook_secret" class="eemts-adm-input" value="" autocomplete="new-password" placeholder="<?php echo esc_attr( $webhook_secret_placeholder ); ?>">
						<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="webhook_secret_clear" value="1"> Clear saved value</label>
					</div>
				</div>
				<div class="eemts-adm-grid-2" style="gap:14px;margin-bottom:14px;">
					<div>
						<label for="eemts-adm-f-bi-endpoint" class="eemts-adm-label">Read-Only BI Connector Endpoint</label>
						<input type="text" id="eemts-adm-f-bi-endpoint" class="eemts-adm-input" readonly value="<?php echo esc_attr( rest_url( 'eemts/v1/bi/summary' ) ); ?>">
					</div>
					<div>
						<label for="eemts-adm-f-bi_api_key" class="eemts-adm-label">BI Connector API Key (<code>X-EEMTS-BI-Key</code> Header)</label>
						<input id="eemts-adm-f-bi_api_key" type="text" name="bi_api_key" class="eemts-adm-input" autocomplete="off" value="<?php echo '' === $bi_key_saved ? esc_attr( wp_generate_password( 32, false ) ) : ''; ?>" placeholder="<?php echo esc_attr( $bi_key_placeholder ); ?>">
						<?php if ( '' !== $bi_key_saved ) : ?><div class="eemts-adm-help" style="font-size:12px;margin-top:4px;">The saved key is not shown again. To replace it, enter a new key and update your BI tool.</div><?php endif; ?>
						<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="bi_api_key_clear" value="1"> Clear saved value</label>
					</div>
				</div>
				<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save BI &amp; Webhook Settings</button>
			</form>
		</div>

		<?php
		$sx_user_id      = function_exists( 'get_current_user_id' ) ? (int) get_current_user_id() : 0;
		$sx_reveal_key   = 'eemts_story_export_new_key_' . $sx_user_id;
		$sx_new_key_data = get_transient( $sx_reveal_key );
		if ( is_array( $sx_new_key_data ) && ! empty( $sx_new_key_data['key'] ) ) {
			delete_transient( $sx_reveal_key );
		} else {
			$sx_new_key_data = null;
		}
		$sx_keys = StoryExportKeyManager::list_keys();
		?>
		<!-- ROW 5: STORY EXPORT API KEYS -->
		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
				<div>
					<h3 class="eemts-adm-card-title">Story Export API Keys</h3>
					<p class="eemts-adm-card-sub">Issue encrypted, rotatable read-only API keys for external storytelling portals and partner reporting systems. Drafts, unsubmitted events, and Internal Only stories are strictly excluded.</p>
				</div>
				<span class="eemts-adm-pill eemts-adm-pill-blue">GET /eemts/v1/stories/export</span>
			</div>

			<?php if ( is_array( $sx_new_key_data ) ) : ?>
				<div class="eemts-adm-alert eemts-adm-alert-success" style="margin-bottom:14px;">
					<div>
						<strong>New Story Export API Key (shown once):</strong>
						<span><?php echo esc_html( (string) ( $sx_new_key_data['label'] ?? '' ) ); ?></span>
					</div>
					<div style="margin-top:6px;">
						<code style="display:inline-block;padding:6px 10px;border-radius:8px;background:#ffffff;border:1px solid var(--ee-border);font-size:13px;user-select:all;word-break:break-all;"><?php echo esc_html( (string) $sx_new_key_data['key'] ); ?></code>
					</div>
					<div class="eemts-adm-help" style="font-size:12px;margin-top:6px;">Copy this key now and store it securely. For security, it cannot be viewed again after you leave or refresh this page.</div>
				</div>
			<?php endif; ?>

			<div class="eemts-adm-grid-2" style="gap:14px;margin-bottom:16px;">
				<div>
					<label for="eemts-adm-f-story-export-endpoint" class="eemts-adm-label">Story Export API Endpoint</label>
					<input type="text" id="eemts-adm-f-story-export-endpoint" class="eemts-adm-input" readonly value="<?php echo esc_attr( rest_url( 'eemts/v1/stories/export' ) ); ?>">
					<div class="eemts-adm-help" style="font-size:12px;margin-top:4px;">Authenticate using <code>Authorization: Bearer &lt;key&gt;</code> or <code>X-EEMTS-API-Key: &lt;key&gt;</code>. Supports <code>?format=tree|flat</code> and filters (<code>continent</code>, <code>region</code>, <code>nation</code>, <code>category</code>, <code>program</code>, <code>date_from</code>, <code>date_to</code>, <code>since</code>, <code>page</code>, <code>per_page</code>).</div>
				</div>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_create_story_export_key">
					<?php wp_nonce_field( 'eemts_create_story_export_key_nonce' ); ?>
					<label for="eemts-adm-f-story-export-key-label" class="eemts-adm-label">Create New API Key</label>
					<div class="eemts-adm-input-row">
						<input id="eemts-adm-f-story-export-key-label" type="text" name="key_label" class="eemts-adm-input" style="flex:1;" maxlength="120" placeholder="e.g. EE Global Website Sync" required>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">
							<?php AdminMenu::the_icon( 'key-round', 'eemts-adm-icon-xs' ); ?>
							<span>Generate Key</span>
						</button>
					</div>
				</form>
			</div>

			<?php if ( empty( $sx_keys ) ) : ?>
				<div class="eemts-adm-empty">No Story Export API keys have been issued yet.</div>
			<?php else : ?>
				<div class="eemts-adm-table-wrap">
					<table class="eemts-adm-table">
						<thead>
							<tr>
								<th>Label</th>
								<th>Prefix</th>
								<th>Status</th>
								<th>Created</th>
								<th>Last Used</th>
								<th>Actions</th>
							</tr>
						</thead>
						<tbody>
							<?php foreach ( array_reverse( $sx_keys ) as $sx_k ) :
								$sx_active = 'active' === (string) ( $sx_k['status'] ?? '' );
								$sx_id     = (string) ( $sx_k['id'] ?? '' );
							?>
								<tr>
									<td>
										<strong><?php echo esc_html( (string) ( $sx_k['label'] ?? '' ) ); ?></strong>
										<?php if ( ! empty( $sx_k['rotated_from'] ) ) : ?>
											<div class="eemts-adm-muted" style="font-size:11px;">Rotated replacement</div>
										<?php endif; ?>
									</td>
									<td class="eemts-adm-num"><code><?php echo esc_html( (string) ( $sx_k['prefix'] ?? '' ) ); ?></code></td>
									<td><span class="eemts-adm-pill <?php echo $sx_active ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'; ?>"><?php echo $sx_active ? 'Active' : 'Revoked'; ?></span></td>
									<td class="eemts-adm-num" style="font-size:12px;"><?php echo esc_html( (string) ( $sx_k['created_at'] ?? '' ) ); ?></td>
									<td class="eemts-adm-num" style="font-size:12px;"><?php echo ! empty( $sx_k['last_used_at'] ) ? esc_html( (string) $sx_k['last_used_at'] ) : '<span class="eemts-adm-muted">Never</span>'; ?></td>
									<td style="white-space:nowrap;">
										<?php if ( $sx_active ) : ?>
											<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0;">
												<input type="hidden" name="action" value="eemts_rotate_story_export_key">
												<input type="hidden" name="key_id" value="<?php echo esc_attr( $sx_id ); ?>">
												<?php wp_nonce_field( 'eemts_rotate_story_export_key_nonce' ); ?>
												<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Rotate</button>
											</form>
											<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0 0 0 6px;">
												<input type="hidden" name="action" value="eemts_revoke_story_export_key">
												<input type="hidden" name="key_id" value="<?php echo esc_attr( $sx_id ); ?>">
												<?php wp_nonce_field( 'eemts_revoke_story_export_key_nonce' ); ?>
												<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Revoke</button>
											</form>
										<?php else : ?>
											<span class="eemts-adm-muted" style="font-size:12px;">Revoked <?php echo esc_html( (string) ( $sx_k['revoked_at'] ?? '' ) ); ?></span>
										<?php endif; ?>
									</td>
								</tr>
							<?php endforeach; ?>
						</tbody>
					</table>
				</div>
			<?php endif; ?>
		</div>

		<script>
		window.EEMTS_ADMIN_ANALYTICS = <?php echo wp_json_encode( $chart_payload ); ?>;
		jQuery(function(){
			if (window.EEMTS_ADMIN_ANALYTICS && window.Chart) {
				var ad = window.EEMTS_ADMIN_ANALYTICS;
				Chart.defaults.font.family = "'Open Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
				Chart.defaults.color = '#7b858b';

				var getAdmTooltipEl = function () {
					var el = document.getElementById('eemts-adm-chart-tooltip');
					if (!el && document.body) {
						el = document.createElement('div');
						el.id = 'eemts-adm-chart-tooltip';
						el.className = 'eemts-adm-chart-tooltip';
						el.setAttribute('role', 'tooltip');
						el.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:100000;opacity:0;background:#ffffff;color:#231f20;border:1px solid #e4e8ec;border-radius:12px;padding:8px 10px;box-shadow:0 8px 24px rgba(16,24,40,0.12);font-family:"Open Sans",system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.4;max-width:260px;transition:opacity 0.1s ease;';
						document.body.appendChild(el);
					}
					return el;
				};
				var hideAdmTooltip = function () {
					var el = document.getElementById('eemts-adm-chart-tooltip');
					if (el) el.style.opacity = '0';
				};
				window.addEventListener('scroll', hideAdmTooltip, { passive: true, capture: true });

				var adminExternalTooltip = function (context) {
					var el = getAdmTooltipEl();
					if (!el) return;
					var tooltip = context.tooltip;
					if (!tooltip || tooltip.opacity === 0) {
						el.style.opacity = '0';
						return;
					}
					while (el.firstChild) {
						el.removeChild(el.firstChild);
					}
					if (tooltip.title && tooltip.title.length) {
						tooltip.title.forEach(function (tLine) {
							var tEl = document.createElement('div');
							tEl.className = 'eemts-adm-chart-tooltip-title';
							tEl.style.cssText = 'font-weight:600;margin-bottom:4px;color:#231f20;';
							tEl.textContent = String(tLine);
							el.appendChild(tEl);
						});
					}
					var bodyLines = (tooltip.body || []).map(function (b) { return b.lines || []; });
					bodyLines.forEach(function (lines, idx) {
						var colObj = (tooltip.labelColors && tooltip.labelColors[idx]) ? tooltip.labelColors[idx] : null;
						var swatchColor = (colObj && typeof colObj.backgroundColor === 'string' && /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))$/.test(colObj.backgroundColor))
							? colObj.backgroundColor
							: '#003595';
						lines.forEach(function (lineText) {
							var row = document.createElement('div');
							row.className = 'eemts-adm-chart-tooltip-row';
							row.style.cssText = 'display:flex;align-items:center;gap:6px;color:#231f20;margin-top:2px;';
							var sw = document.createElement('span');
							sw.style.cssText = 'width:8px;height:8px;border-radius:2px;flex-shrink:0;display:inline-block;';
							sw.style.backgroundColor = swatchColor;
							var txt = document.createElement('span');
							txt.textContent = String(lineText);
							row.appendChild(sw);
							row.appendChild(txt);
							el.appendChild(row);
						});
					});

					var rect = context.chart.canvas.getBoundingClientRect();
					el.style.visibility = 'hidden';
					el.style.opacity = '1';
					var tipW = el.offsetWidth || 160;
					var tipH = el.offsetHeight || 56;
					var margin = 8;
					var left = rect.left + (tooltip.caretX || 0) + 12;
					var top = rect.top + (tooltip.caretY || 0) - tipH - 10;
					if (left + tipW > window.innerWidth - margin) {
						left = rect.left + (tooltip.caretX || 0) - tipW - 12;
					}
					if (top < margin) {
						top = rect.top + (tooltip.caretY || 0) + 12;
					}
					left = Math.max(margin, Math.min(left, Math.max(margin, window.innerWidth - tipW - margin)));
					top = Math.max(margin, Math.min(top, Math.max(margin, window.innerHeight - tipH - margin)));
					el.style.left = Math.round(left) + 'px';
					el.style.top = Math.round(top) + 'px';
					el.style.visibility = 'visible';
					el.style.opacity = '1';
				};

				var tipStyle = {
					enabled: false,
					external: adminExternalTooltip
				};

				var trajCanvas = document.getElementById('eemtsAdminTrajectoryChart');
				if (trajCanvas) {
					trajCanvas.addEventListener('mouseleave', hideAdmTooltip);
					var tLabels = ad.trendLabels.length ? ad.trendLabels : ['Today'];
					var tEvents = ad.trendEvents.length ? ad.trendEvents : [0];
					var tUsers  = ad.trendUsers.length ? ad.trendUsers : [0];
					new Chart(trajCanvas, {
						type: 'bar',
						data: {
							labels: tLabels,
							datasets: [
								{ label: 'Views & Actions', data: tEvents, backgroundColor: '#003595', borderRadius: 8, maxBarThickness: 28 },
								{ label: 'Active Leaders', data: tUsers, backgroundColor: '#81a7a1', borderRadius: 8, maxBarThickness: 28 }
							]
						},
						options: {
							responsive: true,
							maintainAspectRatio: false,
							plugins: { legend: { display: false }, tooltip: tipStyle },
							scales: {
								x: { grid: { display: false }, border: { display: false } },
								y: { beginAtZero: true, border: { display: false }, grid: { color: '#eef2f6' }, ticks: { precision: 0 } }
							}
						}
					});
				}

				var devCanvas = document.getElementById('eemtsAdminDeviceChart');
				if (devCanvas) {
					devCanvas.addEventListener('mouseleave', hideAdmTooltip);
					var dLabels = ad.devLabels.length ? ad.devLabels : ['No Sessions Yet'];
					var dValues = ad.devValues.length ? ad.devValues : [1];
					var dColors = ad.devLabels.length ? ['#003595', '#4f87a9', '#81a7a1', '#d3b337'] : ['#e4e8ec'];
					new Chart(devCanvas, {
						type: 'doughnut',
						data: {
							labels: dLabels,
							datasets: [{ data: dValues, backgroundColor: dColors, borderWidth: 2, borderColor: '#ffffff', hoverOffset: 4 }]
						},
						options: {
							responsive: true,
							maintainAspectRatio: false,
							cutout: '72%',
							plugins: { legend: { display: false }, tooltip: tipStyle }
						}
					});
				}

				var geoCanvas = document.getElementById('eemtsAdminGeoChart');
				if (geoCanvas) {
					geoCanvas.addEventListener('mouseleave', hideAdmTooltip);
					var gLabels = ad.geoLabels.length ? ad.geoLabels : ['Awaiting Visits'];
					var gEvents = ad.geoEvents.length ? ad.geoEvents : [0];
					var gUsers  = (ad.geoUsers && ad.geoUsers.length) ? ad.geoUsers : [0];
					new Chart(geoCanvas, {
						type: 'bar',
						data: {
							labels: gLabels,
							datasets: [
								{ label: 'Portal Views', data: gEvents, backgroundColor: '#003595', borderRadius: 6, maxBarThickness: 18 },
								{ label: 'Active Leaders', data: gUsers, backgroundColor: '#81a7a1', borderRadius: 6, maxBarThickness: 18 }
							]
						},
						options: {
							indexAxis: 'y',
							responsive: true,
							maintainAspectRatio: false,
							plugins: { legend: { display: false }, tooltip: tipStyle },
							scales: {
								x: { beginAtZero: true, border: { display: false }, grid: { color: '#eef2f6' }, ticks: { precision: 0 } },
								y: { grid: { display: false }, border: { display: false } }
							}
						}
					});
				}

				var featCanvas = document.getElementById('eemtsAdminFeaturesChart');
				if (featCanvas) {
					featCanvas.addEventListener('mouseleave', hideAdmTooltip);
					var fLabels = ad.featLabels.length ? ad.featLabels : ['Dashboard'];
					var fValues = ad.featValues.length ? ad.featValues : [0];
					new Chart(featCanvas, {
						type: 'bar',
						data: {
							labels: fLabels,
							datasets: [{ label: 'Interactions', data: fValues, backgroundColor: '#34635c', borderRadius: 8, maxBarThickness: 22 }]
						},
						options: {
							indexAxis: 'y',
							responsive: true,
							maintainAspectRatio: false,
							plugins: { legend: { display: false }, tooltip: tipStyle },
							scales: {
								x: { beginAtZero: true, border: { display: false }, grid: { color: '#eef2f6' }, ticks: { precision: 0 } },
								y: { grid: { display: false }, border: { display: false } }
							}
						}
					});
				}
			}
		});
		</script>
		<?php
	}
}
