<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\I18n\Translator;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "LLM Translation & EE Glossary" tab inside WP Admin -> EEMTS.
 */
class TranslationTab {

	public static function render( string $api_key_placeholder ): void {
		global $wpdb;
		$cur_provider  = (string) get_option( Translator::OPTION_PROVIDER, 'gemini' );
		$cur_gem_model = (string) get_option( Translator::OPTION_GEMINI_MODEL, Translator::DEFAULT_GEMINI_MODEL );
		if ( '' === trim( $cur_gem_model ) ) {
			$cur_gem_model = Translator::DEFAULT_GEMINI_MODEL;
		}
		$cur_ollama_url   = (string) get_option( Translator::OPTION_OLLAMA_URL, '' );
		$cur_ollama_mod   = (string) get_option( Translator::OPTION_OLLAMA_MODEL, 'qwen3:14b' );
		$cur_glossary     = (string) get_option( Translator::OPTION_GLOSSARY, Translator::get_default_glossary() );
		$cur_sys_prompt   = (string) get_option( Translator::OPTION_SYSTEM_PROMPT, Translator::get_default_system_prompt() );
		$cache_count      = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_translation_cache" );
		$official_entries = Translator::get_official_glossary_entries();
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">LLM Translation &amp; EE Glossary</h2>
				<p class="eemts-adm-page-desc">Real-time 9-language translation backed by permanent MySQL caching (<strong><?php echo esc_html( number_format_i18n( $cache_count ) ); ?></strong> cached entries) and <strong><?php echo esc_html( (string) count( $official_entries ) ); ?></strong> official EEI Glossary terms.</p>
			</div>
			<div style="display:flex;gap:8px;flex-wrap:wrap;">
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_test_translation">
					<?php wp_nonce_field( 'eemts_test_translation_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-soft eemts-adm-btn-sm">Test Live Translation</button>
				</form>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_reset_glossary">
					<?php wp_nonce_field( 'eemts_reset_glossary_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" onclick="return confirm('Reset EE Protected Glossary to the latest official EEI Reference (<?php echo esc_attr( (string) count( $official_entries ) ); ?> terms)?');">Reset Glossary to EEI Reference</button>
				</form>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_clear_trans_cache">
					<?php wp_nonce_field( 'eemts_clear_trans_cache_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" onclick="return confirm('Flush all cached translations?');">Flush Cache (<?php echo esc_html( (string) $cache_count ); ?>)</button>
				</form>
			</div>
		</div>

		<div class="eemts-adm-card">
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_translation">
				<?php wp_nonce_field( 'eemts_save_translation_nonce' ); ?>

				<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
					<div>
						<label for="eemts-adm-f-translate_provider" class="eemts-adm-label">Translation Engine</label>
						<select id="eemts-adm-f-translate_provider" name="translate_provider" class="eemts-adm-select">
							<option value="gemini" <?php selected( $cur_provider, 'gemini' ); ?>>Gemini LLM (Google AI Studio — Recommended)</option>
							<option value="google_v2" <?php selected( $cur_provider, 'google_v2' ); ?>>Google Cloud Translation API v2</option>
							<option value="ollama" <?php selected( $cur_provider, 'ollama' ); ?>>Self-Hosted Ollama / OpenAI-Compatible Endpoint</option>
						</select>
					</div>
					<div>
						<label for="eemts-adm-f-translate_api_key" class="eemts-adm-label">API Key (Gemini or Google Cloud)</label>
						<input id="eemts-adm-f-translate_api_key" type="password" name="translate_api_key" class="eemts-adm-input" value="" autocomplete="new-password" placeholder="<?php echo esc_attr( $api_key_placeholder ); ?>">
						<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="translate_api_key_clear" value="1"> Clear saved value</label>
					</div>
				</div>

				<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
					<div>
						<label for="eemts-adm-f-gemini_model" class="eemts-adm-label">Gemini Model</label>
						<input id="eemts-adm-f-gemini_model" type="text" name="gemini_model" class="eemts-adm-input" value="<?php echo esc_attr( $cur_gem_model ); ?>">
					</div>
					<div>
						<label for="eemts-adm-f-ollama_url" class="eemts-adm-label">Ollama Endpoint URL</label>
						<input id="eemts-adm-f-ollama_url" type="url" name="ollama_url" class="eemts-adm-input" value="<?php echo esc_attr( $cur_ollama_url ); ?>" placeholder="http://your-vps:11434/v1/chat/completions">
					</div>
					<div>
						<label for="eemts-adm-f-ollama_model" class="eemts-adm-label">Ollama Model</label>
						<input id="eemts-adm-f-ollama_model" type="text" name="ollama_model" class="eemts-adm-input" value="<?php echo esc_attr( $cur_ollama_mod ); ?>" placeholder="qwen3:14b">
					</div>
				</div>

				<div class="eemts-adm-field">
					<label for="eemts-adm-f-ee_glossary" class="eemts-adm-label">EE Protected Terminology Glossary (<?php echo esc_html( (string) count( $official_entries ) ); ?> Official EEI Rules Active)</label>
					<textarea id="eemts-adm-f-ee_glossary" name="ee_glossary" rows="8" class="eemts-adm-textarea is-code"><?php echo esc_textarea( $cur_glossary ); ?></textarea>
					<p class="eemts-adm-help">Enforces official EEI terminology across all 9 portal languages (e.g., <code>Dr. D. James Kennedy</code>, <code>1962</code> / <code>1972</code>, <code>OJT</code>, <code>Clinic</code>, <code>XEE®</code>, <code>HFK</code>, <code>DC</code>, <code>SYF</code>, <code>EE4G</code>, <code>DR Congo-East</code> / <code>DR Congo-West</code>).</p>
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
					<p class="eemts-adm-card-sub">Authoritative English reference for translators, reviewers, and LLM translation prompts.</p>
				</div>
				<div style="display:flex;gap:8px;flex-wrap:wrap;">
					<input type="search" id="eemts_gloss_search" class="eemts-adm-input" style="min-width:220px;" placeholder="Search EE term, acronym, or guidance...">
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
								<td><?php echo '—' !== $ge['short'] && '' !== $ge['short'] ? '<span class="eemts-adm-pill eemts-adm-pill-blue">' . esc_html( $ge['short'] ) . '</span>' : '<span style="color:#7b858b;">&mdash;</span>'; ?></td>
								<td style="font-size:12px;color:#7b858b;white-space:nowrap;"><?php echo esc_html( $ge['category'] ); ?></td>
								<td style="font-size:12.5px;line-height:1.5;"><?php echo esc_html( $ge['guidance'] ); ?></td>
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
		})();
		</script>
		<?php
	}
}
