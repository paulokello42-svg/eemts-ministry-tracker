<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Pwa\PwaHandler;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Email Templates" tab inside WP Admin -> EEMTS.
 */
class TemplatesTab {

	public static function render( \WP_User $current_user ): void {
		$tpl_catalog = EmailTemplate::get_template_catalog();
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin email template selection parameter.
		$sel_tpl_key = isset( $_GET['tpl'] ) ? sanitize_key( wp_unslash( (string) $_GET['tpl'] ) ) : 'welcome';
		if ( ! isset( $tpl_catalog[ $sel_tpl_key ] ) ) {
			$sel_tpl_key = 'welcome';
		}
		$saved_tpls = get_option( EmailTemplate::OPTION_CUSTOM_TEMPLATES, [] );
		if ( ! is_array( $saved_tpls ) ) {
			$saved_tpls = [];
		}
		$cur_custom      = ( isset( $saved_tpls[ $sel_tpl_key ] ) && is_array( $saved_tpls[ $sel_tpl_key ] ) ) ? $saved_tpls[ $sel_tpl_key ] : [];
		$cur_sub_val     = (string) ( $cur_custom['subject'] ?? $tpl_catalog[ $sel_tpl_key ]['subject'] );
		$cur_lead_val    = (string) ( $cur_custom['lead'] ?? $tpl_catalog[ $sel_tpl_key ]['lead'] );
		$cur_callout_val = (string) ( $cur_custom['callout_body'] ?? ( $tpl_catalog[ $sel_tpl_key ]['callout_body'] ?? '' ) );
		$cur_cta_val     = (string) ( $cur_custom['cta_label'] ?? ( $tpl_catalog[ $sel_tpl_key ]['cta_label'] ?? '' ) );
		$cur_help_val    = (string) ( $cur_custom['help_line'] ?? ( $tpl_catalog[ $sel_tpl_key ]['help_line'] ?? '' ) );
		$custom_count    = count( array_intersect_key( $saved_tpls, $tpl_catalog ) );
		$preview_arr     = EmailTemplate::render_sample( $sel_tpl_key, $current_user->display_name ?: 'Paul Okello', true );
		// Callout text of the sample before custom copy, so the live preview resolves a custom callout like the real email.
		$preview_runtime_callout = EmailTemplate::last_default_callout();
		$preview_catalog_callout = (string) ( $tpl_catalog[ $sel_tpl_key ]['callout_body'] ?? '' );
		?>
		<!-- DEDICATED EMAIL TEMPLATES CONFIGURATION & LIVE STUDIO -->
		<div class="eemts-adm-page-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
			<div>
				<h2 class="eemts-adm-page-title">Email Templates</h2>
				<p class="eemts-adm-page-desc">Customize subject lines, lead copy, guidance callouts, action button labels, and support footers across all 10 automated EEMTS emails. <a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) ); ?>" style="color:#003595;font-weight:600;text-decoration:none;">Configure SMTP Auth &rarr;</a></p>
			</div>
			<span class="eemts-adm-pill <?php echo $custom_count > 0 ? 'eemts-adm-pill-blue' : 'eemts-adm-pill-neutral'; ?>">
				<?php echo esc_html( $custom_count . ' of ' . count( $tpl_catalog ) . ' Customized' ); ?>
			</span>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-grid-2" style="gap:24px;align-items:start;">
				<div>
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" for="eemts_tpl_selector">Select System Email Template (10)</label>
						<select id="eemts_tpl_selector" class="eemts-adm-select" onchange="window.location.href='<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=templates&tpl=' ) ); ?>'+encodeURIComponent(this.value);">
							<?php foreach ( $tpl_catalog as $tk => $tmeta ) :
								$is_cust = isset( $saved_tpls[ $tk ] ) && ! empty( $saved_tpls[ $tk ] );
							?>
								<option value="<?php echo esc_attr( $tk ); ?>" <?php selected( $sel_tpl_key, $tk ); ?>><?php echo esc_html( $tmeta['label'] . ' [' . $tmeta['category'] . '] ' . ( $is_cust ? '★ Customized' : '(Default)' ) ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>

					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="eemts_tpl_editor_form">
						<input type="hidden" name="action" value="eemts_save_mail_template">
						<input type="hidden" name="template_key" value="<?php echo esc_attr( $sel_tpl_key ); ?>">
						<?php wp_nonce_field( 'eemts_save_mail_template_nonce' ); ?>

						<div class="eemts-adm-field">
							<label class="eemts-adm-label" for="eemts_tpl_subject_inp">Email Subject Line *</label>
							<input type="text" id="eemts_tpl_subject_inp" name="tpl_subject" class="eemts-adm-input eemts-tpl-bind" value="<?php echo esc_attr( $cur_sub_val ); ?>" required>
						</div>

						<div class="eemts-adm-field">
							<label class="eemts-adm-label" for="eemts_tpl_lead_inp">Primary Body / Lead Message *</label>
							<textarea id="eemts_tpl_lead_inp" name="tpl_lead" rows="3" class="eemts-adm-input eemts-tpl-bind" style="height:auto;padding:10px 12px;" required><?php echo esc_textarea( $cur_lead_val ); ?></textarea>
						</div>

						<div class="eemts-adm-field">
							<label class="eemts-adm-label" for="eemts_tpl_callout_inp">Callout / Security &amp; Guidance Note (Optional)</label>
							<textarea id="eemts_tpl_callout_inp" name="tpl_callout" rows="2" class="eemts-adm-input eemts-tpl-bind" style="height:auto;padding:10px 12px;" placeholder="Optional highlighted guidance box..."><?php echo esc_textarea( $cur_callout_val ); ?></textarea>
						</div>

						<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
							<div>
								<label class="eemts-adm-label" for="eemts_tpl_cta_inp">Action Button Label</label>
								<input type="text" id="eemts_tpl_cta_inp" name="tpl_cta" class="eemts-adm-input eemts-tpl-bind" value="<?php echo esc_attr( $cur_cta_val ); ?>">
							</div>
							<div>
								<label class="eemts-adm-label" for="eemts_tpl_help_inp">Support / Help Footer Line</label>
								<input type="text" id="eemts_tpl_help_inp" name="tpl_help" class="eemts-adm-input eemts-tpl-bind" value="<?php echo esc_attr( $cur_help_val ); ?>">
							</div>
						</div>

						<div style="margin-bottom:14px;padding:10px 12px;background:#f8fafc;border:1px solid #e4e8ec;border-radius:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
							<span style="font-size:11.5px;font-weight:700;color:#4b5563;">Insert Merge Tag:</span>
							<?php foreach ( array_map( 'trim', explode( ',', (string) $tpl_catalog[ $sel_tpl_key ]['placeholders'] ) ) as $mtag ) : ?>
								<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-insert-merge-tag" data-tag="<?php echo esc_attr( $mtag ); ?>" style="padding:2px 8px;font-size:11px;font-family:monospace;"><?php echo esc_html( $mtag ); ?></button>
							<?php endforeach; ?>
						</div>

						<div style="display:flex;gap:10px;flex-wrap:wrap;">
							<button type="submit" name="tpl_op" value="save" class="eemts-adm-btn eemts-adm-btn-primary">Save Template Copy</button>
							<button type="submit" name="tpl_op" value="reset" formnovalidate class="eemts-adm-btn eemts-adm-btn-outline" onclick="return confirm('Reset this template back to its default EEMTS copy?');">Reset to Default</button>
						</div>
					</form>

					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin-top:16px;padding-top:14px;border-top:1px solid #e4e8ec;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
						<input type="hidden" name="action" value="eemts_test_mail">
						<input type="hidden" name="return_tab" value="templates">
						<input type="hidden" name="template_key" value="<?php echo esc_attr( $sel_tpl_key ); ?>">
						<?php wp_nonce_field( 'eemts_test_mail_nonce' ); ?>
						<input type="email" name="test_email" aria-label="Recipient test email address" class="eemts-adm-input" style="flex:1;min-width:200px;" value="<?php echo esc_attr( (string) get_option( 'admin_email', '' ) ); ?>" required>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline">
							<?php AdminMenu::the_icon( 'send', 'eemts-adm-icon-xs' ); ?>
							<span>Send Live Test</span>
						</button>
					</form>
				</div>

				<div>
					<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
						<div style="font-size:12px;font-weight:700;color:#7b858b;">Subject: <span id="eemts_tpl_live_subj" style="color:#231f20;"><?php echo esc_html( $preview_arr['subject'] ); ?></span></div>
						<div style="display:flex;gap:5px;flex-wrap:wrap;">
							<button type="button" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm" id="eemts_prev_html_btn" style="padding:3px 9px;font-size:11px;">HTML</button>
							<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_text_btn" style="padding:3px 9px;font-size:11px;">Plain Text</button>
							<button type="button" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm" id="eemts_prev_desk_btn" style="padding:3px 9px;font-size:11px;">Desktop</button>
							<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_mob_btn" style="padding:3px 9px;font-size:11px;">Mobile</button>
							<button type="button" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm" id="eemts_prev_light_btn" style="padding:3px 9px;font-size:11px;">Light</button>
							<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_dark_btn" style="padding:3px 9px;font-size:11px;">Dark</button>
							<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_copy_btn" style="padding:3px 9px;font-size:11px;">Copy</button>
						</div>
					</div>
					<div id="eemts_tpl_preview_stage" style="display:flex;justify-content:center;background:#eef2f6;border:1px solid #e4e8ec;border-radius:14px;padding:10px;transition:background-color 0.2s ease;">
						<iframe id="eemts_tpl_preview_frame" srcdoc="<?php echo esc_attr( $preview_arr['html'] ); ?>" style="width:100%;max-width:100%;height:540px;border:0;border-radius:10px;background:#f3f5f7;transition:max-width 0.22s ease;" title="Email Template Live Preview"></iframe>
						<pre id="eemts_tpl_preview_text" style="display:none;width:100%;height:540px;margin:0;padding:16px;overflow:auto;background:#ffffff;border-radius:10px;font-size:12.5px;line-height:1.6;color:#231f20;white-space:pre-wrap;"><?php echo esc_html( $preview_arr['text'] ); ?></pre>
					</div>
					<script>
					(function(){
						var frame = document.getElementById('eemts_tpl_preview_frame');
						var textPre = document.getElementById('eemts_tpl_preview_text');
						var stageBox = document.getElementById('eemts_tpl_preview_stage');
						var subInp = document.getElementById('eemts_tpl_subject_inp');
						var leadInp = document.getElementById('eemts_tpl_lead_inp');
						var calloutInp = document.getElementById('eemts_tpl_callout_inp');
						var ctaInp = document.getElementById('eemts_tpl_cta_inp');
						var helpInp = document.getElementById('eemts_tpl_help_inp');
						var subLbl = document.getElementById('eemts_tpl_live_subj');
						var lightBtn = document.getElementById('eemts_prev_light_btn');
						var darkBtn = document.getElementById('eemts_prev_dark_btn');
						var deskBtn = document.getElementById('eemts_prev_desk_btn');
						var mobBtn = document.getElementById('eemts_prev_mob_btn');
						var htmlBtn = document.getElementById('eemts_prev_html_btn');
						var textBtn = document.getElementById('eemts_prev_text_btn');
						var copyBtn = document.getElementById('eemts_prev_copy_btn');
						var lastFocusedField = leadInp;
						var currentDark = false;
						var currentMode = 'html';
						// The frame starts with the server's real render (HTML and plain text); the editor
						// fields only take over once one of them is edited.
						var dirty = false;
						var runtimeCallout = <?php echo wp_json_encode( $preview_runtime_callout ); ?>;
						var catalogCallout = <?php echo wp_json_encode( $preview_catalog_callout ); ?>;
						var schemeRules = null;

						[subInp, leadInp, calloutInp, ctaInp, helpInp].forEach(function(el){
							if (el) el.addEventListener('focus', function(){ lastFocusedField = el; });
						});

						var sampleMap = {
							'{{first_name}}': <?php echo wp_json_encode( explode( ' ', trim( (string) ( $current_user->display_name ?: 'Paul' ) ) )[0] ); ?>,
							'{{scope_name}}': 'Uganda',
							'{{role_name}}': 'National Director',
							'{{continent_name}}': 'Africa',
							'{{nation_name}}': 'Uganda',
							'{{nd_name}}': <?php echo wp_json_encode( (string) ( $current_user->display_name ?: 'Paul Okello' ) ); ?>,
							'{{year}}': <?php echo wp_json_encode( (string) gmdate( 'Y' ) ); ?>,
							'{{programs_list}}': 'Hope for Kids, Classic EE, XEE®',
							'{{req_code}}': 'HFK-84A2C1',
							'{{program_name}}': 'Hope for Kids',
							'{{requester_name}}': 'Sarah Namukasa',
							'{{material_label}}': 'Activity Book (AB)',
							'{{language}}': 'English (US)',
							'{{quantity}}': '500',
							'{{copies}}': '500 copies',
							'{{status_label}}': <?php echo wp_json_encode( 'record_deletion' === $sel_tpl_key ? 'approved' : 'In Production' ); ?>,
							'{{pathway_label}}': 'Continental Hub Shipment',
							'{{manager_name}}': 'Continental HFK Manager',
							'{{record_type}}': 'implementation',
							'{{record_code}}': 'IMP-UGA-102',
							'{{host_or_church}}': 'Grace Community Church',
							'{{actor_name}}': <?php echo wp_json_encode( (string) ( $current_user->display_name ?: 'Paul Okello' ) ); ?>,
							'{{zone_name}}': 'Kampala',
							'{{outcome_summary}}': '48 Children Graduated',
							'{{overdue_count}}': '2',
							'{{missing_stories}}': '1',
							'{{ongoing_count}}': '14',
							'{{overdue_text}}': '2 classes to graduate',
							'{{stories_text}}': '1 story to add',
							'{{commenter_name}}': 'Sarah Namukasa',
							'{{story_title}}': 'Three children shared the Gospel at home',
							'{{story_url}}': '#story/implementation/IMP-UGA-102/41',
							'{{category}}': 'Mail',
							'{{site_host}}': <?php echo wp_json_encode( wp_parse_url( home_url(), PHP_URL_HOST ) ?: 'Portal' ); ?>,
							'{{timestamp_local}}': <?php echo wp_json_encode( EmailTemplate::format_local_timestamp( 'Uganda' ) ); ?>,
							'{{portal_url}}': <?php echo wp_json_encode( class_exists( '\EEMTS\Pwa\PwaHandler' ) ? PwaHandler::get_portal_url() : home_url( '/eemts-portal/' ) ); ?>,
							'{{admin_url}}': <?php echo wp_json_encode( admin_url( 'admin.php?page=eemts-dashboard&tab=logs' ) ); ?>
						};
						function applyVars(str){
							var out = String(str || '');
							Object.keys(sampleMap).forEach(function(k){ out = out.split(k).join(sampleMap[k]); });
							return out;
						}
						function getFrameDoc(){
							if (!frame) return null;
							return frame.contentDocument || (frame.contentWindow && frame.contentWindow.document) || null;
						}
						// Light/Dark preview: switch the email's own @media (prefers-color-scheme:dark)
						// rules on or off, so the preview always matches what mail apps get.
						function colorSchemeRules(doc){
							if (schemeRules) return schemeRules;
							var found = [];
							Array.prototype.forEach.call(doc.styleSheets || [], function(sheet){
								var rules;
								try { rules = sheet.cssRules; } catch (e) { return; }
								Array.prototype.forEach.call(rules || [], function(rule){
									if (rule.media && /prefers-color-scheme\s*:\s*dark/.test(rule.media.mediaText || '')) found.push(rule);
								});
							});
							schemeRules = found;
							return found;
						}
						function applyForcedTheme(dark){
							currentDark = Boolean(dark);
							var doc = getFrameDoc();
							if (doc) {
								colorSchemeRules(doc).forEach(function(rule){
									try { rule.media.mediaText = currentDark ? 'all' : 'not all'; } catch (e) {}
								});
							}
							if (stageBox) stageBox.style.backgroundColor = currentDark ? '#0f172a' : '#eef2f6';
							if (textPre) {
								textPre.style.backgroundColor = currentDark ? '#131c31' : '#ffffff';
								textPre.style.color = currentDark ? '#f1f5f9' : '#231f20';
							}
							if (lightBtn) lightBtn.className = currentDark ? 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm' : 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
							if (darkBtn) darkBtn.className = currentDark ? 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm' : 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
						}
						// Same rules as EmailTemplate::resolve_callout(): runtime text (notes, guidance,
						// reasons) is never dropped by custom copy.
						function resolveCallout(custom){
							custom = String(custom || '');
							var rt = String(runtimeCallout || '');
							var isRuntime = rt.trim() !== '' && rt.trim() !== String(catalogCallout || '').trim();
							if (!isRuntime) return custom.split('{{runtime_callout}}').join(rt);
							if (custom.trim() === '' || custom.trim() === String(catalogCallout || '').trim()) return rt;
							if (custom.indexOf('{{runtime_callout}}') !== -1) return custom.split('{{runtime_callout}}').join(rt);
							return custom.replace(/\s+$/, '') + '\n\n' + rt;
						}
						function shown(el){
							for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
								if (n.style && n.style.display === 'none') return false;
							}
							return true;
						}
						function txt(el){ return el ? String(el.textContent || '').trim() : ''; }
						// Plain-text version built from the rendered email, in the same order and format as
						// the text part EmailTemplate sends (detail rows included).
						function textFromDoc(doc, subject){
							var out = [];
							out.push(txt(doc.querySelector('.eemts-mail-heading')) + '\n\n');
							var lead = doc.querySelector('.eemts-mail-heading + .eemts-mail-text');
							if (lead) out.push(txt(lead) + '\n\n');
							var rows = '';
							doc.querySelectorAll('.eemts-mail-row-lbl').forEach(function(lbl){
								rows += txt(lbl) + ': ' + txt(lbl.nextElementSibling) + '\n';
							});
							if (rows) out.push(rows + '\n');
							var call = doc.querySelector('.eemts-mail-callout');
							if (call && shown(call)) {
								var cTitle = call.querySelector('.eemts-mail-callout-title');
								var cBody = call.querySelector('.eemts-mail-text');
								if (txt(cBody)) out.push((txt(cTitle) ? txt(cTitle) + ':\n' : '') + String(cBody.textContent || '') + '\n\n');
							}
							var cta = doc.querySelector('a.eemts-mail-cta');
							if (cta && shown(cta) && txt(cta)) out.push(txt(cta) + ': ' + (cta.getAttribute('href') || '') + '\n\n');
							var help = doc.querySelector('.eemts-mail-help');
							if (help && shown(help) && txt(help)) out.push(txt(help) + '\n\n');
							var foot = doc.querySelectorAll('.eemts-mail-footerband p');
							if (foot.length) out.push('--\n' + Array.prototype.map.call(foot, txt).join('\n') + '\n');
							return 'Subject: ' + subject + '\n\n' + out.join('');
						}
						function syncLive(){
							var sVal = subInp ? applyVars(subInp.value) : '';
							var lVal = leadInp ? applyVars(leadInp.value) : '';
							var cVal = calloutInp ? applyVars(resolveCallout(calloutInp.value)) : '';
							var bVal = ctaInp ? applyVars(ctaInp.value) : '';
							var hVal = helpInp ? applyVars(helpInp.value) : '';

							if (subLbl) subLbl.textContent = sVal;
							var doc = getFrameDoc();
							if (doc) {
								var pEl = doc.querySelector('.eemts-mail-heading + .eemts-mail-text');
								if (pEl) pEl.textContent = lVal;

								var callCell = doc.querySelector('.eemts-mail-callout');
								if (cVal.trim() !== '') {
									if (callCell) {
										callCell.closest('table').style.display = '';
										var callTxt = callCell.querySelector('.eemts-mail-text');
										if (callTxt) callTxt.textContent = cVal;
									} else if (pEl) {
										var tbl = doc.createElement('table');
										tbl.setAttribute('role', 'presentation');
										tbl.setAttribute('width', '100%');
										tbl.style.margin = '0 0 24px';
										tbl.innerHTML = '<tr><td align="left" class="eemts-mail-callout" style="background-color:#ffffff;border:1px solid #e4e8ec;border-radius:12px;padding:16px 20px;"><div class="eemts-mail-text" style="font-size:14px;line-height:1.6;color:#231f20;white-space:pre-line;"></div></td></tr>';
										tbl.querySelector('.eemts-mail-text').textContent = cVal;
										// Same place as EmailTemplate::render_layout(): after the details list, before the button.
										var ctaSpot = doc.querySelector('.eemts-mail-cta-wrap');
										var detailsSpot = doc.querySelector('.eemts-mail-details');
										if (ctaSpot) ctaSpot.insertAdjacentElement('beforebegin', tbl);
										else (detailsSpot || pEl).insertAdjacentElement('afterend', tbl);
									}
								} else if (callCell) {
									callCell.closest('table').style.display = 'none';
								}

								var ctaEl = doc.querySelector('a.eemts-mail-cta');
								if (ctaEl) {
									var ctaWrap = ctaEl.closest('.eemts-mail-cta-wrap') || ctaEl.parentElement;
									if (bVal.trim() !== '') {
										ctaWrap.style.display = '';
										ctaEl.textContent = bVal;
									} else {
										ctaWrap.style.display = 'none';
									}
								}

								var helpEl = doc.querySelector('.eemts-mail-help');
								if (hVal.trim() !== '') {
									if (helpEl) {
										helpEl.closest('table').style.display = '';
										helpEl.textContent = hVal;
									} else {
										var mainTd = doc.querySelector('.eemts-mail-heading') && doc.querySelector('.eemts-mail-heading').parentElement;
										if (mainTd) {
											var hTbl = doc.createElement('table');
											hTbl.setAttribute('role', 'presentation');
											hTbl.setAttribute('width', '100%');
											hTbl.style.cssText = 'margin:0;';
											hTbl.innerHTML = '<tr><td align="left"><p class="eemts-mail-muted eemts-mail-help" style="margin:0;font-size:14px;line-height:1.6;color:#5f686d;"></p></td></tr>';
											hTbl.querySelector('.eemts-mail-help').textContent = hVal;
											mainTd.appendChild(hTbl);
										}
									}
								} else if (helpEl) {
									helpEl.closest('table').style.display = 'none';
								}
							}
							if (textPre && doc) {
								textPre.textContent = textFromDoc(doc, sVal);
							}
						}
						function markDirty(){ dirty = true; syncLive(); }

						if (frame) {
							frame.addEventListener('load', function(){
								schemeRules = null;
								applyForcedTheme(currentDark);
								if (dirty) syncLive();
							});
						}
						if (getFrameDoc() && getFrameDoc().readyState === 'complete') applyForcedTheme(currentDark);

						document.querySelectorAll('.eemts-tpl-bind').forEach(function(inp){
							inp.addEventListener('input', markDirty);
						});
						document.querySelectorAll('.eemts-insert-merge-tag').forEach(function(btn){
							btn.addEventListener('click', function(){
								var t = btn.getAttribute('data-tag') || '';
								var target = lastFocusedField || leadInp;
								if (!target || !t) return;
								var start = target.selectionStart || target.value.length;
								target.value = target.value.slice(0, start) + t + target.value.slice(start);
								target.focus();
								markDirty();
							});
						});
						if (lightBtn) lightBtn.addEventListener('click', function(){ applyForcedTheme(false); });
						if (darkBtn) darkBtn.addEventListener('click', function(){ applyForcedTheme(true); });
						if (deskBtn) deskBtn.addEventListener('click', function(){
							if (frame) frame.style.maxWidth = '100%';
							deskBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
							if (mobBtn) mobBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
						});
						if (mobBtn) mobBtn.addEventListener('click', function(){
							if (frame) frame.style.maxWidth = '375px';
							mobBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
							if (deskBtn) deskBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
						});
						if (htmlBtn) htmlBtn.addEventListener('click', function(){
							currentMode = 'html';
							if (frame) frame.style.display = 'block';
							if (textPre) textPre.style.display = 'none';
							htmlBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
							if (textBtn) textBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
						});
						if (textBtn) textBtn.addEventListener('click', function(){
							currentMode = 'text';
							if (dirty) syncLive();
							if (frame) frame.style.display = 'none';
							if (textPre) textPre.style.display = 'block';
							textBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
							if (htmlBtn) htmlBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
						});
						if (copyBtn) copyBtn.addEventListener('click', function(){
							if (dirty) syncLive();
							var doc = getFrameDoc();
							var payload = currentMode === 'text'
								? (textPre ? textPre.textContent : '')
								: (doc && doc.documentElement ? '<!DOCTYPE html>' + doc.documentElement.outerHTML : '');
							if (!payload || !navigator.clipboard) return;
							navigator.clipboard.writeText(payload).then(function(){
								var orig = copyBtn.textContent;
								copyBtn.textContent = 'Copied!';
								setTimeout(function(){ copyBtn.textContent = orig; }, 1400);
							}).catch(function(){});
						});
					})();
					</script>
				</div>
			</div>
		</div>
		<?php
	}
}
