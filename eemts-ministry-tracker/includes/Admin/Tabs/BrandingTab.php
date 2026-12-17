<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Auth\SessionManager;
use EEMTS\Frontend\ReactScreens;
use EEMTS\Pwa\PwaHandler;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Branding & Logos" tab inside WP Admin -> EEMTS.
 */
class BrandingTab {

	public static function render(): void {
		$b_title    = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
		$b_org      = (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' );
		$b_color    = (string) get_option( 'eemts_brand_logo_color', '' );
		$b_white    = (string) get_option( 'eemts_brand_logo_white', '' );
		$b_favicon  = (string) get_option( 'eemts_brand_favicon', '' );
		$b_app_icon = (string) get_option( 'eemts_brand_app_icon', '' );
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">Branding &amp; Logos</h2>
				<p class="eemts-adm-page-desc">Customize your organization identity across the Login Screen, Executive Portal, Welcome &amp; System emails, and browser tab icon.</p>
			</div>
		</div>

		<div class="eemts-adm-card">
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_branding">
				<?php wp_nonce_field( 'eemts_save_branding_nonce' ); ?>

				<div class="eemts-adm-grid-2" style="margin-bottom:18px;">
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" for="b_portal_title">Portal Name</label>
						<input type="text" id="b_portal_title" name="brand_portal_title" class="eemts-adm-input" value="<?php echo esc_attr( $b_title ); ?>" required>
					</div>
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" for="b_org_name">Organization Name</label>
						<input type="text" id="b_org_name" name="brand_org_name" class="eemts-adm-input" value="<?php echo esc_attr( $b_org ); ?>" required>
					</div>
				</div>

				<?php
				$bundled_logo_light = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-logo-light.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/ee-logo-light.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
				$bundled_logo_dark  = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-logo-dark.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/ee-logo-dark.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
				$bundled_favicon    = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-badge.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/ee-badge.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
				$bundled_app_icon   = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/eemts-icon-192.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/eemts-icon-192.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
				?>
				<div class="eemts-adm-field">
					<label class="eemts-adm-label" for="b_logo_color">Ministry Logo (Color / Blue &mdash; Login Screen, Portal Header &amp; System Emails)</label>
					<div class="eemts-adm-input-row">
						<input type="url" id="b_logo_color" name="brand_logo_color" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_color ); ?>" placeholder="Leave blank to use bundled assets/icons/ee-logo-light.png">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_logo_color" data-preview="prev_logo_color">Upload / Select Logo</button>
					</div>
					<p class="eemts-adm-help">Bundled default: <code>assets/icons/ee-logo-light.png</code>. Leave blank to load directly from the plugin folder.</p>
					<div id="prev_logo_color" class="eemts-adm-preview-box">
						<?php if ( $b_color || $bundled_logo_light ) : ?><img src="<?php echo esc_url( $b_color ?: $bundled_logo_light ); ?>" alt="Color Logo"><?php endif; ?>
					</div>
				</div>

				<div class="eemts-adm-field">
					<label class="eemts-adm-label" for="b_logo_white">Alternate White / Light Logo (Dark Mode &amp; Dark Email Surfaces)</label>
					<div class="eemts-adm-input-row">
						<input type="url" id="b_logo_white" name="brand_logo_white" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_white ); ?>" placeholder="Leave blank to use bundled assets/icons/ee-logo-dark.png">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_logo_white" data-preview="prev_logo_white">Upload / Select Logo</button>
					</div>
					<p class="eemts-adm-help">Bundled default: <code>assets/icons/ee-logo-dark.png</code>.</p>
					<div id="prev_logo_white" class="eemts-adm-preview-box is-dark">
						<?php if ( $b_white || $bundled_logo_dark ) : ?><img src="<?php echo esc_url( $b_white ?: $bundled_logo_dark ); ?>" alt="White Logo"><?php endif; ?>
					</div>
				</div>

				<div class="eemts-adm-field">
					<label class="eemts-adm-label" for="b_favicon">Browser Favicon &amp; WP Admin Sidebar Menu Icon (32&times;32 or 64&times;64 PNG/SVG/ICO)</label>
					<div class="eemts-adm-input-row">
						<input type="url" id="b_favicon" name="brand_favicon" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_favicon ); ?>" placeholder="Leave blank to use bundled assets/icons/ee-badge.png">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_favicon" data-preview="prev_favicon">Upload / Select Favicon</button>
					</div>
					<p class="eemts-adm-help">Bundled default: <code>assets/icons/ee-badge.png</code>.</p>
					<div id="prev_favicon" class="eemts-adm-preview-box">
						<?php if ( $b_favicon || $bundled_favicon ) : ?><img src="<?php echo esc_url( $b_favicon ?: $bundled_favicon ); ?>" style="height:32px;width:32px;" alt="Favicon"><?php endif; ?>
					</div>
				</div>

				<div class="eemts-adm-field">
					<label class="eemts-adm-label" for="b_app_icon">Mobile &amp; Desktop App Icon (512&times;512 PNG &mdash; Android, iOS Home Screen &amp; Desktop PWA)</label>
					<div class="eemts-adm-input-row">
						<input type="url" id="b_app_icon" name="brand_app_icon" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_app_icon ); ?>" placeholder="Leave blank to use bundled assets/icons/eemts-icon-192.png &amp; 512.png">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_app_icon" data-preview="prev_app_icon">Upload / Select App Icon</button>
					</div>
					<p class="eemts-adm-help">Bundled defaults: <code>assets/icons/eemts-icon-192.png</code> &amp; <code>assets/icons/eemts-icon-512.png</code>. Leave blank to load directly from the plugin folder.</p>
					<div id="prev_app_icon" class="eemts-adm-preview-box">
						<?php if ( $b_app_icon || $bundled_app_icon ) : ?><img src="<?php echo esc_url( $b_app_icon ?: $bundled_app_icon ); ?>" style="height:56px;width:56px;border-radius:12px;" alt="App Icon"><?php endif; ?>
					</div>
				</div>

				<?php
				$gw_client_id = trim( (string) get_option( 'eemts_google_workspace_client_id', '' ) );
				$gw_enabled   = '' !== $gw_client_id && SessionManager::is_valid_google_client_id( $gw_client_id );
				$gw_origin    = ReactScreens::url_origin( PwaHandler::get_portal_url() );
				?>
				<div class="eemts-adm-field" style="margin-top:18px;padding-top:18px;border-top:1px solid #e4e8ec;">
					<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
						<label class="eemts-adm-label" for="b_gw_client_id" style="margin-bottom:0;">Google Workspace (@eeworks.org) OAuth 2.0 Client ID (Optional Direct Sign-In)</label>
						<span class="eemts-adm-badge <?php echo $gw_enabled ? 'eemts-adm-badge-ok' : 'eemts-adm-badge-muted'; ?>">
							<?php echo $gw_enabled ? 'Enabled (@eeworks.org)' : 'Not Configured'; ?>
						</span>
					</div>
					<input type="text" id="b_gw_client_id" name="google_workspace_client_id" class="eemts-adm-input" value="<?php echo esc_attr( $gw_client_id ); ?>" placeholder="1234567890-abc.apps.googleusercontent.com" pattern="[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com" title="Must end with .apps.googleusercontent.com (leave blank to disable)">
					<p class="eemts-adm-help">Enables direct <strong>Continue with Google Workspace</strong> sign-in exclusively for verified <code>@eeworks.org</code> accounts alongside 4-digit PIN and Fingerprint login. In Google Cloud Console &rarr; APIs &amp; Services &rarr; Credentials &rarr; OAuth 2.0 Web Client ID, authorize JavaScript origin: <code><?php echo esc_html( $gw_origin ); ?></code>.</p>
				</div>

				<div style="margin-top:22px;">
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Branding &amp; Logos</button>
				</div>
			</form>
		</div>
		<?php
	}
}
