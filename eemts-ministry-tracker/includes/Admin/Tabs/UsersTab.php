<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Roles & User Access" tab inside WP Admin -> EEMTS.
 */
class UsersTab {

	/**
	 * @param array<int, array<string, mixed>> $roles
	 * @param array<int, object>               $users
	 * @param array<int, array<string, mixed>> $flat_continents
	 * @param array<int, array<string, mixed>> $flat_regions
	 * @param array<int, array<string, mixed>> $flat_nations
	 * @param array<int, array<string, mixed>> $flat_churches
	 * @param array<int, object>               $programs
	 */
	public static function render(
		array $roles,
		array $users,
		array $flat_continents,
		array $flat_regions,
		array $flat_nations,
		array $flat_churches,
		array $programs,
		string $portal_url
	): void {
		$active_user_cnt = count( array_filter( $users, static fn( $u ) => ! empty( $u->is_active ) ) );
		$verified_cnt    = count( array_filter( $users, static fn( $u ) => ! empty( $u->email_verified_at ) || ! empty( $u->pin_hash ) ) );
		$totp_user_cnt   = count( array_filter( $users, static fn( $u ) => ! empty( $u->totp_enabled ) ) );
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">Roles &amp; User Access</h2>
				<p class="eemts-adm-page-desc">Authorize leaders with one or more EE leadership roles, multi-jurisdiction scope, and program access.</p>
			</div>
		</div>

		<div class="eemts-adm-alert eemts-adm-alert-info">
			<strong>Day-to-day access is managed in the portal.</strong>
			Grant, edit and revoke access, resend welcome emails, send PIN reset links and reset 2FA from the portal's Admin tab<?php if ( $portal_url ) : ?> (<a href="<?php echo esc_url( $portal_url ); ?>" target="_blank" rel="noopener noreferrer">open the portal</a>)<?php endif; ?>. Use this page for roles and their capabilities, and for emergency recovery when no one can sign in.
		</div>

		<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'users', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Active</span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $active_user_cnt ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Active Leaders</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'key-round', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue">PIN Ready</span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $verified_cnt ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Onboarded Accounts</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'shield-check', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-neutral">2FA</span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $totp_user_cnt ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Authenticator 2FA Active</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'award', 'eemts-adm-icon-md' ); ?></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( count( $roles ) ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Configured Roles</div>
			</div>
		</div>

		<div class="eemts-adm-grid-2" style="margin-bottom:20px;">
			<!-- Grant / Update User Access -->
			<div class="eemts-adm-card" id="eemts-user-editor-card" style="margin-bottom:0;">
				<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:14px;">
					<h3 class="eemts-adm-card-title" id="eemts-user-form-title" style="margin:0;">Grant / Update User Access</h3>
					<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts-user-form-clear-btn" style="display:none;">New User</button>
				</div>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="eemts-user-access-form">
					<input type="hidden" name="action" value="eemts_save_user">
					<?php wp_nonce_field( 'eemts_save_user_nonce' ); ?>
					<div class="eemts-adm-grid-2" style="gap:12px;margin-bottom:14px;">
						<div>
							<label for="eemts_usr_name" class="eemts-adm-label">Full Name *</label>
							<input type="text" id="eemts_usr_name" name="full_name" class="eemts-adm-input" placeholder="e.g. Jane Doe" required>
						</div>
						<div>
							<label for="eemts_usr_email" class="eemts-adm-label">Authorized Email *</label>
							<input type="email" id="eemts_usr_email" name="email" class="eemts-adm-input" placeholder="leader@eeworks.org" required>
						</div>
					</div>

					<div class="eemts-adm-field">
						<label class="eemts-adm-label" id="eemts_usr_roles_lbl">Assign Role(s) &mdash; Select one or more *</label>
						<div class="eemts-adm-checklist" id="eemts_usr_roles_box" role="group" aria-labelledby="eemts_usr_roles_lbl">
							<?php foreach ( $roles as $rl ) : ?>
								<label>
									<input type="checkbox" class="eemts-usr-role-cb" name="roles[]" value="<?php echo esc_attr( (string) $rl['name'] ); ?>">
									<span><strong><?php echo esc_html( (string) $rl['name'] ); ?></strong> <span style="color:#5f686d;font-size:11.5px;">(<?php echo esc_html( ucfirst( (string) $rl['scope_level'] ) ); ?>)</span></span>
								</label>
							<?php endforeach; ?>
						</div>
					</div>

					<div class="eemts-adm-grid-2" style="gap:12px;margin-bottom:16px;">
						<div>
							<label for="eemts_usr_scopes" class="eemts-adm-label">Jurisdiction Scope(s)</label>
							<select id="eemts_usr_scopes" name="jurisdiction_scope[]" multiple size="5" class="eemts-adm-select" style="height:auto;">
								<option value="All">Global (All Continents)</option>
								<?php foreach ( $flat_continents as $c ) : ?>
									<option value="<?php echo esc_attr( $c['name'] ); ?>">[Continent] <?php echo esc_html( $c['name'] ); ?></option>
								<?php endforeach; ?>
								<?php foreach ( $flat_regions as $r ) : ?>
									<option value="<?php echo esc_attr( $r['name'] ); ?>">[Region] <?php echo esc_html( $r['name'] ); ?></option>
								<?php endforeach; ?>
								<?php foreach ( $flat_nations as $fn ) : ?>
									<option value="<?php echo esc_attr( $fn['name'] ); ?>">[Nation] <?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
								<?php endforeach; ?>
								<?php foreach ( $flat_churches as $fc ) : ?>
									<option value="<?php echo esc_attr( 'church:' . (int) $fc['id'] ); ?>">[Church] <?php echo esc_html( $fc['nation_name'] . ' › ' . $fc['name'] ); ?></option>
								<?php endforeach; ?>
							</select>
							<p class="eemts-adm-help">Hold Ctrl/Cmd to select multiple.</p>
						</div>
						<div>
							<label for="eemts_usr_progs" class="eemts-adm-label">Program Access</label>
							<select id="eemts_usr_progs" name="program_ids[]" multiple size="5" class="eemts-adm-select" style="height:auto;">
								<option value="0" selected>All EE Programs</option>
								<?php foreach ( $programs as $p ) : ?>
									<option value="<?php echo esc_attr( (string) $p->id ); ?>"><?php echo esc_html( (string) $p->name ); ?></option>
								<?php endforeach; ?>
							</select>
						</div>
					</div>

					<div class="eemts-adm-field" style="margin-bottom:14px;">
						<label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
							<input type="checkbox" id="eemts_usr_send_welcome" name="send_welcome_email" value="1" checked>
							<span>Send automated Welcome &amp; First-Time Setup Link email to this leader</span>
						</label>
					</div>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save User Access</button>
				</form>
			</div>

			<!-- Create / Manage Leadership Roles -->
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<h3 class="eemts-adm-card-title" style="margin-bottom:14px;">Create Custom Leadership Role</h3>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="eemts_save_role">
					<?php wp_nonce_field( 'eemts_save_role_nonce' ); ?>
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-role_name" class="eemts-adm-label">Role Name *</label>
						<input id="eemts-adm-f-role_name" type="text" name="role_name" class="eemts-adm-input" placeholder="e.g. Youth Evangelism Specialist" required>
					</div>
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-scope_level" class="eemts-adm-label">Default Hierarchy Tier</label>
						<select id="eemts-adm-f-scope_level" name="scope_level" class="eemts-adm-select">
							<option value="nation">Nation (Tier 4)</option>
							<option value="region">Region (Tier 3)</option>
							<option value="continent">Continent (Tier 2)</option>
							<option value="global">Global (Tier 1)</option>
						</select>
					</div>
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" id="eemts-adm-role-caps-lbl">Capabilities</label>
						<div class="eemts-adm-checklist" role="group" aria-labelledby="eemts-adm-role-caps-lbl">
							<label><input type="checkbox" name="can_edit_records" value="1"> Create &amp; Edit Workshops / Implementations</label>
							<label><input type="checkbox" name="can_approve_records" value="1"> Approve / Flag Records</label>
							<label><input type="checkbox" name="can_view_reports" value="1"> View Executive Reports &amp; Analytics</label>
							<label><input type="checkbox" name="can_approve_logistics" value="1"> Approve / Dispatch Restock Logistics</label>
							<label><input type="checkbox" name="can_archive_stories" value="1"> Communications Story Review / Archive</label>
							<label><input type="checkbox" name="can_manage_strategic_plan" value="1"> Manage Annual Strategic Plan</label>
							<label><input type="checkbox" name="can_manage_users" value="1"> Manage Users &amp; Roles</label>
						</div>
					</div>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline">Save Custom Role</button>
				</form>

				<?php
				$custom_roles_only = array_filter( $roles, static fn( $r ) => empty( $r['is_system'] ) && (int) ( $r['id'] ?? 0 ) > 0 );
				if ( ! empty( $custom_roles_only ) ) :
				?>
					<div style="margin-top:16px;padding-top:12px;border-top:1px solid #e4e8ec;">
						<div class="eemts-adm-label" style="margin-bottom:8px;">Custom Roles Created</div>
						<?php foreach ( $custom_roles_only as $cr ) : ?>
							<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #f1f5f9;">
								<span class="small"><strong><?php echo esc_html( (string) $cr['name'] ); ?></strong> (<?php echo esc_html( ucfirst( (string) $cr['scope_level'] ) ); ?>)</span>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_delete_role">
									<input type="hidden" name="role_id" value="<?php echo esc_attr( (string) (int) $cr['id'] ); ?>">
									<?php wp_nonce_field( 'eemts_delete_role_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-danger eemts-adm-btn-sm" onclick="return confirm('Delete custom role?');">Delete</button>
								</form>
							</div>
						<?php endforeach; ?>
					</div>
				<?php endif; ?>
			</div>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
				<div>
					<h3 class="eemts-adm-card-title">Authorized Leaders (<span id="eemts_usr_visible_cnt"><?php echo esc_html( (string) count( $users ) ); ?></span>)</h3>
					<p class="eemts-adm-card-sub">Select Edit on any leader to update roles, multi-jurisdiction scopes, or program access.</p>
				</div>
				<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
					<input type="search" id="eemts_usr_search_inp" class="eemts-adm-input" style="min-width:210px;" placeholder="Search name, email, or nation...">
					<select id="eemts_usr_role_filter" class="eemts-adm-select" style="width:auto;">
						<option value="">All Roles</option>
						<?php foreach ( $roles as $rl ) : ?>
							<option value="<?php echo esc_attr( strtolower( (string) $rl['name'] ) ); ?>"><?php echo esc_html( (string) $rl['name'] ); ?></option>
						<?php endforeach; ?>
					</select>
					<select id="eemts_usr_status_filter" class="eemts-adm-select" style="width:auto;">
						<option value="all">All Statuses</option>
						<option value="active">Active Only</option>
						<option value="suspended">Suspended Only</option>
					</select>
				</div>
			</div>
			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table" id="eemts_authorized_users_table">
					<thead><tr><th>Name &amp; Email</th><th>Role(s) &amp; Scope</th><th>Security Status</th><th>Logins</th><th>Actions</th></tr></thead>
					<tbody>
						<?php foreach ( $users as $u ) :
							$is_u_act  = ! empty( $u->is_active );
							$has_pin   = ! empty( $u->pin_hash );
							$has_2fa   = ! empty( $u->totp_enabled );
							$is_verif  = ! empty( $u->email_verified_at ) || $has_pin;
							$p_ids_raw = (string) ( $u->program_ids ?? 'ALL' );
							$p_ids_arr = ( 'ALL' === strtoupper( trim( $p_ids_raw ) ) || '' === trim( $p_ids_raw ) )
								? [ 0 ]
								: ( json_decode( $p_ids_raw, true ) ?: [ 0 ] );
						?>
							<tr class="eemts-usr-row"
								data-search="<?php echo esc_attr( strtolower( (string) $u->full_name . ' ' . (string) $u->email . ' ' . (string) $u->jurisdiction_scope . ' ' . (string) $u->role ) ); ?>"
								data-role="<?php echo esc_attr( strtolower( (string) $u->role ) ); ?>"
								data-status="<?php echo $is_u_act ? 'active' : 'suspended'; ?>">
								<td>
									<strong><?php echo esc_html( (string) $u->full_name ); ?></strong>
									<?php if ( ! $is_u_act ) : ?><span class="eemts-adm-pill eemts-adm-pill-err" style="margin-left:4px;">Suspended</span><?php endif; ?>
									<div style="font-size:12px;color:#5f686d;"><?php echo esc_html( (string) $u->email ); ?></div>
								</td>
								<td>
									<div style="font-size:12.5px;font-weight:600;"><?php echo esc_html( (string) $u->role ); ?></div>
									<span class="eemts-adm-pill eemts-adm-pill-neutral" style="margin-top:3px;"><?php echo esc_html( (string) $u->jurisdiction_scope ); ?></span>
								</td>
								<td>
									<div style="display:flex;flex-wrap:wrap;gap:4px;">
										<span class="eemts-adm-pill <?php echo $has_pin ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo $has_pin ? 'PIN Set' : ( $is_verif ? 'Verified' : 'Setup Pending' ); ?></span>
										<?php if ( $has_2fa ) : ?><span class="eemts-adm-pill eemts-adm-pill-blue">2FA Active</span><?php endif; ?>
									</div>
								</td>
								<td class="eemts-adm-num">
									<strong><?php echo esc_html( (string) ( $u->login_count ?? 0 ) ); ?></strong>
									<?php if ( ! empty( $u->last_login_at ) ) : ?>
										<div style="font-size:11px;color:#5f686d;"><?php echo esc_html( substr( (string) $u->last_login_at, 0, 10 ) ); ?></div>
									<?php endif; ?>
								</td>
								<td>
									<div style="display:flex;gap:6px;flex-wrap:wrap;">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-edit-user-btn"
											data-name="<?php echo esc_attr( (string) $u->full_name ); ?>"
											data-email="<?php echo esc_attr( (string) $u->email ); ?>"
											data-roles="<?php echo esc_attr( (string) $u->role ); ?>"
											data-scopes="<?php echo esc_attr( (string) $u->jurisdiction_scope ); ?>"
											data-progs="<?php echo esc_attr( wp_json_encode( $p_ids_arr ) ); ?>">Edit</button>
										<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
											<input type="hidden" name="action" value="eemts_admin_resend_welcome">
											<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) (int) $u->id ); ?>">
											<?php wp_nonce_field( 'eemts_admin_resend_welcome_nonce' ); ?>
											<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Send Setup Link</button>
										</form>
										<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
											<input type="hidden" name="action" value="eemts_admin_reset_pin">
											<input type="hidden" name="user_email" value="<?php echo esc_attr( (string) $u->email ); ?>">
											<?php wp_nonce_field( 'eemts_admin_reset_pin_nonce' ); ?>
											<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Reset PIN</button>
										</form>
										<?php if ( $has_2fa ) : ?>
											<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
												<input type="hidden" name="action" value="eemts_admin_reset_2fa">
												<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) (int) $u->id ); ?>">
												<?php wp_nonce_field( 'eemts_admin_reset_2fa_nonce' ); ?>
												<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" onclick="return confirm('Reset Authenticator 2FA for this user?');">Reset 2FA</button>
											</form>
										<?php endif; ?>
										<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
											<input type="hidden" name="action" value="eemts_toggle_user_status">
											<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) (int) $u->id ); ?>">
											<input type="hidden" name="set_active" value="<?php echo $is_u_act ? '0' : '1'; ?>">
											<?php wp_nonce_field( 'eemts_toggle_user_status_nonce' ); ?>
											<button type="submit" class="eemts-adm-btn <?php echo $is_u_act ? 'eemts-adm-btn-danger' : 'eemts-adm-btn-primary'; ?> eemts-adm-btn-sm" onclick="return confirm('<?php echo $is_u_act ? 'Suspend portal access for this leader?' : 'Reactivate portal access for this leader?'; ?>');"><?php echo $is_u_act ? 'Suspend' : 'Reactivate'; ?></button>
										</form>
									</div>
								</td>
							</tr>
						<?php endforeach; ?>
					</tbody>
				</table>
			</div>
		</div>

		<script>
		(function(){
			var sInp = document.getElementById('eemts_usr_search_inp');
			var rSel = document.getElementById('eemts_usr_role_filter');
			var stSel = document.getElementById('eemts_usr_status_filter');
			var cntEl = document.getElementById('eemts_usr_visible_cnt');
			function filterUsers(){
				var q = (sInp ? sInp.value : '').toLowerCase().trim();
				var rf = (rSel ? rSel.value : '').toLowerCase().trim();
				var sf = (stSel ? stSel.value : 'all');
				var vis = 0;
				document.querySelectorAll('#eemts_authorized_users_table tbody .eemts-usr-row').forEach(function(tr){
					var hay = tr.getAttribute('data-search') || '';
					var rl = tr.getAttribute('data-role') || '';
					var st = tr.getAttribute('data-status') || 'active';
					var ok = (!q || hay.indexOf(q) !== -1) && (!rf || rl.indexOf(rf) !== -1) && (sf === 'all' || st === sf);
					tr.style.display = ok ? '' : 'none';
					if (ok) vis++;
				});
				if (cntEl) cntEl.textContent = String(vis);
			}
			if (sInp) sInp.addEventListener('input', filterUsers);
			if (rSel) rSel.addEventListener('change', filterUsers);
			if (stSel) stSel.addEventListener('change', filterUsers);

			document.querySelectorAll('.eemts-edit-user-btn').forEach(function(btn){
				btn.addEventListener('click', function(){
					var nm = btn.getAttribute('data-name') || '';
					var em = btn.getAttribute('data-email') || '';
					var roles = (btn.getAttribute('data-roles') || '').split(',').map(function(s){ return s.trim(); }).filter(Boolean);
					var scopes = (btn.getAttribute('data-scopes') || '').split(',').map(function(s){ return s.trim(); }).filter(Boolean);
					var progs = [];
					try { progs = JSON.parse(btn.getAttribute('data-progs') || '[0]').map(String); } catch (e) { progs = ['0']; }

					var nInp = document.getElementById('eemts_usr_name');
					var eInp = document.getElementById('eemts_usr_email');
					if (nInp) nInp.value = nm;
					if (eInp) eInp.value = em;
					document.querySelectorAll('.eemts-usr-role-cb').forEach(function(cb){
						cb.checked = roles.indexOf(cb.value) !== -1;
					});
					var scSel = document.getElementById('eemts_usr_scopes');
					if (scSel) {
						Array.from(scSel.options).forEach(function(opt){
							opt.selected = scopes.indexOf(opt.value) !== -1;
						});
					}
					var prSel = document.getElementById('eemts_usr_progs');
					if (prSel) {
						Array.from(prSel.options).forEach(function(opt){
							opt.selected = progs.indexOf(opt.value) !== -1;
						});
					}
					var wChk = document.getElementById('eemts_usr_send_welcome');
					if (wChk) wChk.checked = false;
					var tLbl = document.getElementById('eemts-user-form-title');
					if (tLbl) tLbl.textContent = 'Edit Leader Access: ' + nm;
					var clrBtn = document.getElementById('eemts-user-form-clear-btn');
					if (clrBtn) clrBtn.style.display = 'inline-flex';
					document.getElementById('eemts-user-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
				});
			});
			document.getElementById('eemts-user-form-clear-btn')?.addEventListener('click', function(){
				document.getElementById('eemts-user-access-form')?.reset();
				var tLbl = document.getElementById('eemts-user-form-title');
				if (tLbl) tLbl.textContent = 'Grant / Update User Access';
				this.style.display = 'none';
			});
		})();
		</script>
		<?php
	}
}
