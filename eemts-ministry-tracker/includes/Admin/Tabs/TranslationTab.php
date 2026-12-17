<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;
use EEMTS\I18n\Translator;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Translation & EE Glossary" tab inside WP Admin -> EEMTS.
 */
class TranslationTab {

	/**
	 * Renders the WP Admin Translation & EE Glossary settings, diagnostics, and reference table.
	 */
	public static function render( string $api_key_placeholder, string $azure_key_placeholder = '' ): void {
		global $wpdb;

		if ( '' === $azure_key_placeholder ) {
			$azure_key_placeholder = 'Enter Azure Translator key (encrypted at rest)';
		}

		$provider_labels = [
			'gemini'    => 'Google AI Studio (Gemini)',
			'azure'     => 'Azure AI Translator',
			'google_v2' => 'Google Cloud Translation v2',
			'ollama'    => 'Self-Hosted Ollama',
		];

		$cur_provider = (string) get_option( Translator::OPTION_PROVIDER, 'gemini' );
		if ( ! isset( $provider_labels[ $cur_provider ] ) ) {
			$cur_provider = 'gemini';
		}
		$cur_secondary = (string) get_option( Translator::OPTION_SECONDARY_PROVIDER, 'auto' );
		if ( ! in_array( $cur_secondary, [ 'auto', 'azure', 'gemini', 'google_v2', 'ollama', 'none' ], true ) ) {
			$cur_secondary = 'auto';
		}
		$failover_enabled   = Translator::is_failover_enabled();
		$cur_gem_model      = Translator::normalize_gemini_model( (string) get_option( Translator::OPTION_GEMINI_MODEL, Translator::DEFAULT_GEMINI_MODEL ) );
		$cur_azure_region   = Translator::get_azure_region();
		$cur_azure_endpoint = Translator::get_azure_endpoint();
		$cur_ollama_url     = (string) get_option( Translator::OPTION_OLLAMA_URL, '' );
		$cur_ollama_mod     = (string) get_option( Translator::OPTION_OLLAMA_MODEL, 'qwen3:14b' );
		$cur_daily_budget   = Translator::daily_translation_budget();
		$usage_info         = Translator::translation_usage_today();
		$usage_count        = (int) ( $usage_info['count'] ?? 0 );
		$cur_glossary       = (string) get_option( Translator::OPTION_GLOSSARY, Translator::get_default_glossary() );
		$cur_sys_prompt     = (string) get_option( Translator::OPTION_SYSTEM_PROMPT, Translator::get_default_system_prompt() );
		$cache_count        = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_translation_cache" );
		$official_entries   = Translator::get_official_glossary_entries();

		$gemini_configured  = Translator::is_provider_configured( 'gemini' );
		$azure_configured   = Translator::is_provider_configured( 'azure' );
		$provider_chain     = Translator::get_provider_chain();
		$resolved_secondary = Translator::resolve_secondary_provider( $cur_provider );
		$last_status        = get_transient( Translator::TRANSIENT_LAST_STATUS );

		$chain_display = ! empty( $provider_chain )
			? implode( ' -> ', array_map( static fn( string $p ): string => $provider_labels[ $p ] ?? $p, $provider_chain ) )
			: 'No provider configured';
		$budget_limit_reached = $cur_daily_budget > 0 && $usage_count >= $cur_daily_budget;
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title" style="display:flex;align-items:center;gap:8px;">
					<?php AdminMenu::the_icon( 'languages', 'eemts-adm-icon-md' ); ?>
					<span>Translation &amp; EE Glossary</span>
				</h2>
				<p class="eemts-adm-page-desc">
					Real-time 9-language translation backed by permanent MySQL caching (<strong><?php echo esc_html( number_format_i18n( $cache_count ) ); ?></strong> cached entries), <strong><?php echo esc_html( (string) count( $official_entries ) ); ?></strong> official EEI Glossary terms, and automatic failover (<code><?php echo esc_html( $chain_display ); ?></code>).
				</p>
			</div>
			<div style="display:flex;gap:8px;flex-wrap:wrap;">
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_test_translation">
					<?php wp_nonce_field( 'eemts_test_translation_nonce' ); ?>
					<input type="hidden" name="test_locale" value="fr">
					<input type="hidden" name="test_mode" value="auto">
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-soft eemts-adm-btn-sm">
						<?php AdminMenu::the_icon( 'sparkles', 'eemts-adm-icon-xs' ); ?>
						<span>Test Live Translation</span>
					</button>
				</form>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_reset_glossary">
					<?php wp_nonce_field( 'eemts_reset_glossary_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" data-confirm="<?php echo esc_attr( sprintf( 'Reset EE Protected Glossary to the latest official EEI Reference (%d terms)?', count( $official_entries ) ) ); ?>">
						<?php AdminMenu::the_icon( 'book-open', 'eemts-adm-icon-xs' ); ?>
						<span>Reset Glossary to EEI Reference</span>
					</button>
				</form>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_clear_trans_cache">
					<?php wp_nonce_field( 'eemts_clear_trans_cache_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" data-confirm="Flush all cached translations?">
						<?php AdminMenu::the_icon( 'refresh-cw', 'eemts-adm-icon-xs' ); ?>
						<span>Flush Cache (<?php echo esc_html( (string) $cache_count ); ?>)</span>
					</button>
				</form>
			</div>
		</div>

		<!-- Provider & Failover Diagnostics Card -->
		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title" style="display:flex;align-items:center;gap:8px;">
						<?php AdminMenu::the_icon( 'activity', 'eemts-adm-icon-sm' ); ?>
						<span>Provider &amp; Failover Diagnostics</span>
					</h3>
					<p class="eemts-adm-card-sub">Live status for Google AI Studio, Azure AI Translator v3.0, active failover routing, UTC daily budget, and interactive connection testing.</p>
				</div>
				<span class="eemts-adm-pill <?php echo ! empty( $provider_chain ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>">
					<?php echo ! empty( $provider_chain ) ? 'Translation Ready' : 'Credentials Needed'; ?>
				</span>
			</div>

			<div class="eemts-adm-grid-4" style="margin-bottom:18px;">
				<div style="background:#f7f9fa;border:1px solid var(--ee-border);border-radius:12px;padding:14px;">
					<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
						<span style="font-size:var(--ee-fs-sm);font-weight:600;color:var(--ee-text);display:inline-flex;align-items:center;gap:6px;">
							<?php AdminMenu::the_icon( 'sparkles', 'eemts-adm-icon-xs' ); ?>
							<span>Google AI Studio</span>
						</span>
						<span class="eemts-adm-pill <?php echo $gemini_configured ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>">
							<?php echo $gemini_configured ? 'Key Set' : 'Not Set'; ?>
						</span>
					</div>
					<div class="eemts-adm-kv-line">
						<span class="eemts-adm-muted">Model</span>
						<code><?php echo esc_html( $cur_gem_model ); ?></code>
					</div>
					<div class="eemts-adm-kv-line">
						<span class="eemts-adm-muted">API Path</span>
						<span>Interactions + generateContent</span>
					</div>
				</div>

				<div style="background:#f7f9fa;border:1px solid var(--ee-border);border-radius:12px;padding:14px;">
					<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
						<span style="font-size:var(--ee-fs-sm);font-weight:600;color:var(--ee-text);display:inline-flex;align-items:center;gap:6px;">
							<?php AdminMenu::the_icon( 'server', 'eemts-adm-icon-xs' ); ?>
							<span>Azure AI Translator</span>
						</span>
						<span class="eemts-adm-pill <?php echo $azure_configured ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'; ?>">
							<?php echo $azure_configured ? 'Key Set' : 'Not Set'; ?>
						</span>
					</div>
					<div class="eemts-adm-kv-line" style="gap:8px;">
						<span class="eemts-adm-muted">Endpoint</span>
						<code style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:170px;" title="<?php echo esc_attr( $cur_azure_endpoint ); ?>"><?php echo esc_html( $cur_azure_endpoint ); ?></code>
					</div>
					<div class="eemts-adm-kv-line">
						<span class="eemts-adm-muted">Region</span>
						<code><?php echo esc_html( '' !== $cur_azure_region ? $cur_azure_region : 'global' ); ?></code>
					</div>
				</div>

				<div style="background:#f7f9fa;border:1px solid var(--ee-border);border-radius:12px;padding:14px;">
					<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
						<span style="font-size:var(--ee-fs-sm);font-weight:600;color:var(--ee-text);display:inline-flex;align-items:center;gap:6px;">
							<?php AdminMenu::the_icon( 'shield-check', 'eemts-adm-icon-xs' ); ?>
							<span>Failover Chain</span>
						</span>
						<span class="eemts-adm-pill <?php echo $failover_enabled ? 'eemts-adm-pill-blue' : 'eemts-adm-pill-warn'; ?>">
							<?php echo $failover_enabled ? 'Auto Failover On' : 'Failover Off'; ?>
						</span>
					</div>
					<div class="eemts-adm-kv-line">
						<span class="eemts-adm-muted">Primary</span>
						<span><?php echo esc_html( $provider_labels[ $cur_provider ] ); ?></span>
					</div>
					<div class="eemts-adm-kv-line">
						<span class="eemts-adm-muted">Secondary</span>
						<span><?php echo '' !== $resolved_secondary ? esc_html( $provider_labels[ $resolved_secondary ] ?? $resolved_secondary ) : 'None'; ?></span>
					</div>
				</div>

				<div style="background:#f7f9fa;border:1px solid var(--ee-border);border-radius:12px;padding:14px;">
					<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
						<span style="font-size:var(--ee-fs-sm);font-weight:600;color:var(--ee-text);display:inline-flex;align-items:center;gap:6px;">
							<?php AdminMenu::the_icon( 'activity', 'eemts-adm-icon-xs' ); ?>
							<span>UTC Daily Budget</span>
						</span>
						<span class="eemts-adm-pill <?php echo $budget_limit_reached ? 'eemts-adm-pill-err' : 'eemts-adm-pill-blue'; ?>">
							<?php echo $budget_limit_reached ? 'Budget Reached' : ( 0 === $cur_daily_budget ? 'Unlimited' : 'Active Guard' ); ?>
						</span>
					</div>
					<div class="eemts-adm-kv-line">
						<span class="eemts-adm-muted">Used Today</span>
						<span class="eemts-adm-num"><?php echo esc_html( number_format_i18n( $usage_count ) ); ?> / <?php echo $cur_daily_budget > 0 ? esc_html( number_format_i18n( $cur_daily_budget ) ) : 'Unlimited'; ?></span>
					</div>
					<div class="eemts-adm-kv-line">
						<span class="eemts-adm-muted">Active Chain</span>
						<span><?php echo esc_html( ! empty( $provider_chain ) ? implode( ' -> ', $provider_chain ) : 'none' ); ?></span>
					</div>
				</div>
			</div>

			<div style="background:#f7f9fa;border:1px solid var(--ee-border);border-radius:12px;padding:12px 14px;margin-bottom:18px;">
				<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:4px;">
					<span style="font-size:var(--ee-fs-xs);font-weight:600;text-transform:uppercase;letter-spacing:var(--ee-tracking-caps);color:var(--ee-muted-text);">Last Provider / Failover Event</span>
					<?php if ( is_array( $last_status ) ) : ?>
						<span class="eemts-adm-pill <?php echo ! empty( $last_status['ok'] ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>">
							<?php echo ! empty( $last_status['ok'] ) ? 'Succeeded' : 'Failed'; ?>
							<?php if ( ! empty( $last_status['failover'] ) ) : ?>
								(Failover)
							<?php endif; ?>
						</span>
					<?php endif; ?>
				</div>
				<?php if ( is_array( $last_status ) ) : ?>
					<p class="eemts-adm-card-sub" style="margin:0;">
						Provider: <strong><?php echo esc_html( (string) ( $last_status['used_provider'] ?? $last_status['primary'] ?? 'unknown' ) ); ?></strong>
						&bull; Primary: <strong><?php echo esc_html( (string) ( $last_status['primary'] ?? $cur_provider ) ); ?></strong>
						&bull; Locale: <code><?php echo esc_html( (string) ( $last_status['locale'] ?? '—' ) ); ?></code>
						&bull; Latency: <span class="eemts-adm-num"><?php echo esc_html( (string) (int) ( $last_status['latency_ms'] ?? 0 ) ); ?> ms</span>
						<?php if ( ! empty( $last_status['ts'] ) ) : ?>
							&bull; Recorded: <span><?php echo esc_html( (string) $last_status['ts'] ); ?></span>
						<?php endif; ?>
						<?php if ( ! empty( $last_status['error'] ) ) : ?>
							<br><span style="color:var(--ee-red);"><?php echo esc_html( (string) $last_status['error'] ); ?></span>
						<?php endif; ?>
					</p>
				<?php else : ?>
					<p class="eemts-adm-card-sub" style="margin:0;">No recent live translation or failover telemetry recorded yet.</p>
				<?php endif; ?>
			</div>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_test_translation">
				<?php wp_nonce_field( 'eemts_test_translation_nonce' ); ?>
				<div class="eemts-adm-grid-3" style="align-items:end;">
					<div>
						<label for="eemts-adm-f-test_locale" class="eemts-adm-label">Target Test Locale</label>
						<select id="eemts-adm-f-test_locale" name="test_locale" class="eemts-adm-select">
							<?php
							foreach ( Translator::SUPPORTED_LOCALES as $loc_code => $loc_meta ) :
								if ( 'en-US' === $loc_code ) {
									continue;
								}
								?>
								<option value="<?php echo esc_attr( $loc_code ); ?>" <?php selected( $loc_code, 'fr' ); ?>>
									<?php echo esc_html( $loc_meta['label'] . ' (' . $loc_code . ')' ); ?>
								</option>
							<?php endforeach; ?>
						</select>
					</div>
					<div>
						<label for="eemts-adm-f-test_mode" class="eemts-adm-label">Diagnostic Mode</label>
						<select id="eemts-adm-f-test_mode" name="test_mode" class="eemts-adm-select">
							<option value="auto">Auto (Configured Primary + Failover)</option>
							<option value="gemini">Google AI Studio Only (Gemini)</option>
							<option value="azure">Azure AI Translator Only</option>
							<option value="failover">Simulate Primary Failure (Verify Failover)</option>
						</select>
					</div>
					<div>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">
							<?php AdminMenu::the_icon( 'shield-check', 'eemts-adm-icon-xs' ); ?>
							<span>Run Provider Test</span>
						</button>
					</div>
				</div>
				<p class="eemts-adm-help">Tests a sample containing EEI protected terminology, HTML markup, and a format placeholder to verify live delivery and preservation rules.</p>
			</form>
		</div>

		<!-- Engine Configuration Form -->
		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title" style="display:flex;align-items:center;gap:8px;">
						<?php AdminMenu::the_icon( 'key-round', 'eemts-adm-icon-sm' ); ?>
						<span>Engine Routing, Encrypted Credentials &amp; EE Glossary</span>
					</h3>
					<p class="eemts-adm-card-sub">All API keys are encrypted at rest with AES-256-CBC and never echoed back into this form.</p>
				</div>
			</div>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_translation">
				<?php wp_nonce_field( 'eemts_save_translation_nonce' ); ?>

				<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
					<div>
						<label for="eemts-adm-f-translate_provider" class="eemts-adm-label">Primary Translation Engine</label>
						<select id="eemts-adm-f-translate_provider" name="translate_provider" class="eemts-adm-select">
							<option value="gemini" <?php selected( $cur_provider, 'gemini' ); ?>>Google AI Studio (Gemini — Recommended)</option>
							<option value="azure" <?php selected( $cur_provider, 'azure' ); ?>>Azure AI Translator v3.0</option>
							<option value="google_v2" <?php selected( $cur_provider, 'google_v2' ); ?>>Google Cloud Translation API v2</option>
							<option value="ollama" <?php selected( $cur_provider, 'ollama' ); ?>>Self-Hosted Ollama / OpenAI-Compatible Endpoint</option>
						</select>
					</div>
					<div>
						<label for="eemts-adm-f-translate_secondary_provider" class="eemts-adm-label">Secondary Failover Engine</label>
						<select id="eemts-adm-f-translate_secondary_provider" name="translate_secondary_provider" class="eemts-adm-select">
							<option value="auto" <?php selected( $cur_secondary, 'auto' ); ?>>Auto (Gemini &lt;-&gt; Azure AI Translator)</option>
							<option value="azure" <?php selected( $cur_secondary, 'azure' ); ?>>Azure AI Translator v3.0</option>
							<option value="gemini" <?php selected( $cur_secondary, 'gemini' ); ?>>Google AI Studio (Gemini)</option>
							<option value="google_v2" <?php selected( $cur_secondary, 'google_v2' ); ?>>Google Cloud Translation API v2</option>
							<option value="ollama" <?php selected( $cur_secondary, 'ollama' ); ?>>Self-Hosted Ollama</option>
							<option value="none" <?php selected( $cur_secondary, 'none' ); ?>>None (Disable Secondary)</option>
						</select>
					</div>
				</div>

				<div class="eemts-adm-field" style="padding:12px 14px;background:#f7f9fa;border:1px solid var(--ee-border);border-radius:12px;">
					<label for="eemts-adm-f-translate_failover_enabled" style="display:flex;align-items:center;gap:8px;font-size:var(--ee-fs-sm);font-weight:600;color:var(--ee-text);cursor:pointer;">
						<input id="eemts-adm-f-translate_failover_enabled" type="checkbox" name="translate_failover_enabled" value="1" <?php checked( $failover_enabled ); ?>>
						<span>Enable automatic failover to secondary provider on HTTP, rate-limit, timeout, or terminology-integrity errors</span>
					</label>
				</div>

				<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
					<div>
						<label for="eemts-adm-f-translate_api_key" class="eemts-adm-label">Google AI Studio / Cloud Translation API Key</label>
						<input id="eemts-adm-f-translate_api_key" type="password" name="translate_api_key" class="eemts-adm-input" value="" autocomplete="new-password" placeholder="<?php echo esc_attr( $api_key_placeholder ); ?>">
						<label for="eemts-adm-f-translate_api_key_clear" style="display:inline-flex;align-items:center;gap:6px;margin-top:6px;font-size:var(--ee-fs-xs);color:var(--ee-muted-text);cursor:pointer;">
							<input id="eemts-adm-f-translate_api_key_clear" type="checkbox" name="translate_api_key_clear" value="1">
							<span>Clear saved Google API key</span>
						</label>
					</div>
					<div>
						<label for="eemts-adm-f-gemini_model" class="eemts-adm-label">Gemini Model</label>
						<input id="eemts-adm-f-gemini_model" type="text" name="gemini_model" class="eemts-adm-input" value="<?php echo esc_attr( $cur_gem_model ); ?>" placeholder="<?php echo esc_attr( Translator::DEFAULT_GEMINI_MODEL ); ?>">
						<p class="eemts-adm-help">Uses Interactions API with automatic <code>generateContent</code> fallback. Retired models (such as <code>gemini-2.5-flash</code>) automatically migrate to <code><?php echo esc_html( Translator::DEFAULT_GEMINI_MODEL ); ?></code>.</p>
					</div>
				</div>

				<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
					<div>
						<label for="eemts-adm-f-azure_translator_key" class="eemts-adm-label">Azure AI Translator Subscription Key</label>
						<input id="eemts-adm-f-azure_translator_key" type="password" name="azure_translator_key" class="eemts-adm-input" value="" autocomplete="new-password" placeholder="<?php echo esc_attr( $azure_key_placeholder ); ?>">
						<label for="eemts-adm-f-azure_translator_key_clear" style="display:inline-flex;align-items:center;gap:6px;margin-top:6px;font-size:var(--ee-fs-xs);color:var(--ee-muted-text);cursor:pointer;">
							<input id="eemts-adm-f-azure_translator_key_clear" type="checkbox" name="azure_translator_key_clear" value="1">
							<span>Clear saved Azure key</span>
						</label>
					</div>
					<div>
						<label for="eemts-adm-f-azure_translator_region" class="eemts-adm-label">Azure Translator Region</label>
						<input id="eemts-adm-f-azure_translator_region" type="text" name="azure_translator_region" class="eemts-adm-input" value="<?php echo esc_attr( $cur_azure_region ); ?>" placeholder="eastus (blank for global resource)">
						<p class="eemts-adm-help">Sent as <code>Ocp-Apim-Subscription-Region</code> when set; leave blank for global multi-service resources.</p>
					</div>
					<div>
						<label for="eemts-adm-f-azure_translator_endpoint" class="eemts-adm-label">Azure Translator Endpoint (HTTPS)</label>
						<input id="eemts-adm-f-azure_translator_endpoint" type="url" name="azure_translator_endpoint" class="eemts-adm-input" value="<?php echo esc_attr( $cur_azure_endpoint ); ?>" placeholder="<?php echo esc_attr( Translator::DEFAULT_AZURE_ENDPOINT ); ?>">
						<p class="eemts-adm-help">Global default or custom <code>https://*.cognitiveservices.azure.com</code> resource endpoint.</p>
					</div>
				</div>

				<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
					<div>
						<label for="eemts-adm-f-ollama_url" class="eemts-adm-label">Ollama Endpoint URL</label>
						<input id="eemts-adm-f-ollama_url" type="url" name="ollama_url" class="eemts-adm-input" value="<?php echo esc_attr( $cur_ollama_url ); ?>" placeholder="http://your-vps:11434/v1/chat/completions">
					</div>
					<div>
						<label for="eemts-adm-f-ollama_model" class="eemts-adm-label">Ollama Model</label>
						<input id="eemts-adm-f-ollama_model" type="text" name="ollama_model" class="eemts-adm-input" value="<?php echo esc_attr( $cur_ollama_mod ); ?>" placeholder="qwen3:14b">
					</div>
					<div>
						<label for="eemts-adm-f-daily_budget" class="eemts-adm-label">Daily String Budget (UTC)</label>
						<input id="eemts-adm-f-daily_budget" type="number" min="0" step="1" name="daily_budget" class="eemts-adm-input" value="<?php echo esc_attr( (string) $cur_daily_budget ); ?>">
						<p class="eemts-adm-help">Uncached strings translated per UTC day (<code>0</code> = unlimited). Shared across primary and failover attempts.</p>
					</div>
				</div>

				<div class="eemts-adm-field">
					<label for="eemts-adm-f-ee_glossary" class="eemts-adm-label">EE Protected Terminology Glossary (<?php echo esc_html( (string) count( $official_entries ) ); ?> Official EEI Rules Active)</label>
					<textarea id="eemts-adm-f-ee_glossary" name="ee_glossary" rows="8" class="eemts-adm-textarea is-code"><?php echo esc_textarea( $cur_glossary ); ?></textarea>
					<p class="eemts-adm-help">Enforces official EEI terminology across all 9 portal languages (e.g., <code>Dr. D. James Kennedy</code>, <code>1962</code> / <code>1972</code>, <code>OJT</code>, <code>Clinic</code>, <code>XEE&reg;</code>, <code>HFK</code>, <code>DC</code>, <code>SYF</code>, <code>EE4G</code>, <code>DR Congo-East</code> / <code>DR Congo-West</code>).</p>
				</div>

				<div class="eemts-adm-field">
					<label for="eemts-adm-f-ee_system_prompt" class="eemts-adm-label">EE LLM System Prompt</label>
					<textarea id="eemts-adm-f-ee_system_prompt" name="ee_system_prompt" rows="5" class="eemts-adm-textarea is-code"><?php echo esc_textarea( $cur_sys_prompt ); ?></textarea>
				</div>

				<div style="margin-top:18px;">
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Translation &amp; Glossary Settings</button>
				</div>
			</form>
		</div>

		<!-- Searchable Official EEI Translation Glossary Reference -->
		<div class="eemts-adm-card" style="margin-top:20px;">
			<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
				<div>
					<h3 class="eemts-adm-card-title">Official EEI Translation Glossary Reference (<?php echo esc_html( (string) count( $official_entries ) ); ?> Terms)</h3>
					<p class="eemts-adm-card-sub">Authoritative English reference for translators, reviewers, and protected terminology enforcement across Google AI Studio and Azure AI Translator.</p>
				</div>
				<div style="display:flex;gap:8px;flex-wrap:wrap;">
					<label for="eemts_gloss_search" class="screen-reader-text">Search EEI Glossary</label>
					<input type="search" id="eemts_gloss_search" class="eemts-adm-input" style="min-width:220px;" placeholder="Search EE term, acronym, or guidance...">
					<label for="eemts_gloss_cat_filter" class="screen-reader-text">Filter Glossary Category</label>
					<select id="eemts_gloss_cat_filter" class="eemts-adm-select" style="width:auto;">
						<option value="">All Categories</option>
						<?php
						$g_cats = array_values( array_unique( array_map( static fn( $e ) => $e['category'], $official_entries ) ) );
						foreach ( $g_cats as $gc ) :
							?>
							<option value="<?php echo esc_attr( strtolower( $gc ) ); ?>"><?php echo esc_html( $gc ); ?></option>
						<?php endforeach; ?>
					</select>
				</div>
			</div>
			<div class="eemts-adm-table-wrap" style="max-height:420px;overflow-y:auto;">
				<table class="eemts-adm-table" id="eemts_gloss_ref_table">
					<thead><tr><th>English Term</th><th>Short Form</th><th>Category</th><th>Meaning &amp; Translation Guidance</th></tr></thead>
					<tbody>
						<?php foreach ( $official_entries as $ge ) : ?>
							<tr class="eemts-gloss-row"
								data-search="<?php echo esc_attr( strtolower( $ge['term'] . ' ' . $ge['short'] . ' ' . $ge['category'] . ' ' . $ge['guidance'] ) ); ?>"
								data-cat="<?php echo esc_attr( strtolower( $ge['category'] ) ); ?>">
								<td><strong><?php echo esc_html( $ge['term'] ); ?></strong></td>
								<td><?php echo '—' !== $ge['short'] && '' !== $ge['short'] ? '<span class="eemts-adm-pill eemts-adm-pill-blue">' . esc_html( $ge['short'] ) . '</span>' : '<span style="color:var(--ee-muted-text);">&mdash;</span>'; ?></td>
								<td style="font-size:var(--ee-fs-xs);color:var(--ee-muted-text);white-space:nowrap;"><?php echo esc_html( $ge['category'] ); ?></td>
								<td style="font-size:var(--ee-fs-xs);line-height:1.5;"><?php echo esc_html( $ge['guidance'] ); ?></td>
							</tr>
						<?php endforeach; ?>
					</tbody>
				</table>
			</div>
		</div>

		<script>
		(function(){
			var gSearch = document.getElementById('eemts_gloss_search');
			var gCat = document.getElementById('eemts_gloss_cat_filter');
			function filterGlossary(){
				var q = (gSearch ? gSearch.value : '').toLowerCase().trim();
				var c = (gCat ? gCat.value : '').toLowerCase().trim();
				document.querySelectorAll('#eemts_gloss_ref_table tbody .eemts-gloss-row').forEach(function(tr){
					var hay = tr.getAttribute('data-search') || '';
					var cat = tr.getAttribute('data-cat') || '';
					tr.style.display = ((!q || hay.indexOf(q) !== -1) && (!c || cat === c)) ? '' : 'none';
				});
			}
			if (gSearch) gSearch.addEventListener('input', filterGlossary);
			if (gCat) gCat.addEventListener('change', filterGlossary);
			document.querySelectorAll('.eemts-adm-wrap [data-confirm]').forEach(function(el){
				el.addEventListener('click', function(e){
					var msg = el.getAttribute('data-confirm') || '';
					if (msg && !window.confirm(msg)) {
						e.preventDefault();
					}
				});
			});
		})();
		</script>
		<?php
	}
}
