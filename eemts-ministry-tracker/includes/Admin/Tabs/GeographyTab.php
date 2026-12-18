<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Geography\WorldNations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "4-Tier Geography" tab inside WP Admin -> EEMTS.
 */
class GeographyTab {

	/**
	 * @param array<int, array<string, mixed>> $flat_continents
	 * @param array<int, array<string, mixed>> $flat_regions
	 * @param array<int, array<string, mixed>> $flat_nations
	 */
	public static function render( array $flat_continents, array $flat_regions, array $flat_nations ): void {
		global $wpdb;
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin edit-item selection parameter.
		$edit_nat_id = isset( $_GET['edit_nation'] ) ? absint( wp_unslash( $_GET['edit_nation'] ) ) : 0;
		$edit_nat    = $edit_nat_id > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_nations WHERE id = %d", $edit_nat_id ) ) : null;
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">4-Tier Geography</h2>
				<p class="eemts-adm-page-desc">Manage Global &rarr; Continent &rarr; Region &rarr; Nation hierarchy with world flags and National Director contacts.</p>
			</div>
		</div>

		<div class="eemts-adm-grid-3" style="margin-bottom:20px;">
			<!-- Tier 2: Continent -->
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<h3 class="eemts-adm-card-title" style="margin-bottom:14px;">Add Continent (Tier 2)</h3>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="eemts_save_continent">
					<?php wp_nonce_field( 'eemts_save_continent_nonce' ); ?>
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-name" class="eemts-adm-label">Continent Name *</label>
						<input id="eemts-adm-f-name" type="text" name="name" class="eemts-adm-input" placeholder="e.g. Middle East" required>
					</div>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Continent</button>
				</form>
			</div>

			<!-- Tier 3: Region -->
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<h3 class="eemts-adm-card-title" style="margin-bottom:14px;">Add Region (Tier 3)</h3>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="eemts_save_region">
					<?php wp_nonce_field( 'eemts_save_region_nonce' ); ?>
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-continent_id" class="eemts-adm-label">Parent Continent *</label>
						<select id="eemts-adm-f-continent_id" name="continent_id" class="eemts-adm-select" required>
							<?php foreach ( $flat_continents as $c ) : ?>
								<option value="<?php echo esc_attr( (string) $c['id'] ); ?>"><?php echo esc_html( $c['name'] ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-name-2" class="eemts-adm-label">Region Name *</label>
						<input id="eemts-adm-f-name-2" type="text" name="name" class="eemts-adm-input" placeholder="e.g. East Africa" required>
					</div>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Region</button>
				</form>
			</div>

			<!-- Tier 4: Place/Edit Nation -->
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head" style="margin-bottom:12px;">
					<h3 class="eemts-adm-card-title"><?php echo $edit_nat ? 'Edit: ' . esc_html( WorldNations::get_flag( (string) $edit_nat->name ) . ' ' . $edit_nat->name ) : 'Place Nation in Region (Tier 4)'; ?></h3>
					<?php if ( $edit_nat ) : ?>
						<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Cancel</a>
					<?php endif; ?>
				</div>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="eemts_save_nation">
					<input type="hidden" name="nation_id" value="<?php echo esc_attr( (string) ( $edit_nat ? (int) $edit_nat->id : 0 ) ); ?>">
					<?php wp_nonce_field( 'eemts_save_nation_nonce' ); ?>
					<div class="eemts-adm-field">
						<label for="eemts_adm_world_nation" class="eemts-adm-label">Select World Nation *</label>
						<select name="name" id="eemts_adm_world_nation" class="eemts-adm-select" required>
							<option value="">&mdash; Select Nation &mdash;</option>
							<?php foreach ( WorldNations::all() as $wn ) : ?>
								<option value="<?php echo esc_attr( $wn['name'] ); ?>" data-iso3="<?php echo esc_attr( $wn['iso3'] ); ?>" data-continent="<?php echo esc_attr( $wn['continent'] ); ?>" <?php selected( $edit_nat ? (string) $edit_nat->name : '', $wn['name'] ); ?>><?php echo esc_html( $wn['flag'] . ' ' . $wn['name'] . ' (' . $wn['iso3'] . ')' ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>
					<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
						<div>
							<label for="eemts_adm_continent" class="eemts-adm-label">Continent *</label>
							<select name="continent_id" id="eemts_adm_continent" class="eemts-adm-select" required>
								<?php foreach ( $flat_continents as $c ) : ?>
									<option value="<?php echo esc_attr( (string) $c['id'] ); ?>" data-cname="<?php echo esc_attr( (string) $c['name'] ); ?>" <?php selected( $edit_nat ? (int) $edit_nat->continent_id : 0, (int) $c['id'] ); ?>><?php echo esc_html( $c['name'] ); ?></option>
								<?php endforeach; ?>
							</select>
						</div>
						<div>
							<label for="eemts-adm-f-region_id" class="eemts-adm-label">Region</label>
							<select id="eemts-adm-f-region_id" name="region_id" class="eemts-adm-select">
								<option value="0">&mdash; General &mdash;</option>
								<?php foreach ( $flat_regions as $r ) : ?>
									<option value="<?php echo esc_attr( (string) $r['id'] ); ?>" <?php selected( $edit_nat ? (int) $edit_nat->region_id : 0, (int) $r['id'] ); ?>><?php echo esc_html( $r['continent_name'] . ' › ' . $r['name'] ); ?></option>
								<?php endforeach; ?>
							</select>
						</div>
					</div>
					<input type="hidden" name="iso_code" id="eemts_adm_iso3" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->iso_code : '' ); ?>">
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-nd_name" class="eemts-adm-label">National Director Name *</label>
						<input id="eemts-adm-f-nd_name" type="text" name="nd_name" class="eemts-adm-input" placeholder="Full Name" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->nd_name : '' ); ?>" required>
					</div>
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-nd_email" class="eemts-adm-label">National Director Email *</label>
						<input id="eemts-adm-f-nd_email" type="email" name="nd_email" class="eemts-adm-input" placeholder="nd@nation.org" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->nd_email : '' ); ?>" required>
					</div>
					<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:14px;">
						<div>
							<label for="eemts-adm-f-coord_name" class="eemts-adm-label">Nat. Comms Name</label>
							<input id="eemts-adm-f-coord_name" type="text" name="coord_name" class="eemts-adm-input" placeholder="Optional" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->coord_name : '' ); ?>">
						</div>
						<div>
							<label for="eemts-adm-f-coord_email" class="eemts-adm-label">Nat. Comms Email</label>
							<input id="eemts-adm-f-coord_email" type="email" name="coord_email" class="eemts-adm-input" placeholder="Optional" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->coord_email : '' ); ?>">
						</div>
					</div>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm"><?php echo $edit_nat ? 'Update Nation' : 'Save Nation'; ?></button>
				</form>
			</div>
		</div>

		<?php
		$all_continents = $wpdb->get_results( "SELECT id, name, slug, sort_order, is_active FROM {$wpdb->prefix}eemts_continents ORDER BY sort_order ASC, name ASC", ARRAY_A ) ?: [];
		$all_regions    = $wpdb->get_results(
			"SELECT r.id, r.name, r.sort_order, r.is_active, COALESCE(c.name, '—') AS continent_name
			 FROM {$wpdb->prefix}eemts_regions r
			 LEFT JOIN {$wpdb->prefix}eemts_continents c ON r.continent_id = c.id
			 ORDER BY c.sort_order ASC, r.sort_order ASC, r.name ASC",
			ARRAY_A
		) ?: [];
		$all_nations    = $wpdb->get_results(
			"SELECT n.*, COALESCE(c.name, '—') AS continent_name, COALESCE(r.name, 'General Region') AS region_name
			 FROM {$wpdb->prefix}eemts_nations n
			 LEFT JOIN {$wpdb->prefix}eemts_continents c ON n.continent_id = c.id
			 LEFT JOIN {$wpdb->prefix}eemts_regions r ON n.region_id = r.id
			 ORDER BY c.sort_order ASC, r.sort_order ASC, n.name ASC",
			ARRAY_A
		) ?: [];
		?>
		<div class="eemts-adm-grid-2" style="margin-bottom:20px;">
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head">
					<h3 class="eemts-adm-card-title">Continents (<?php echo esc_html( (string) count( $all_continents ) ); ?>)</h3>
				</div>
				<div class="eemts-adm-table-wrap">
					<table class="eemts-adm-table">
						<thead>
							<tr>
								<th>Continent</th>
								<th>Order</th>
								<th>Status</th>
								<th>Action</th>
							</tr>
						</thead>
						<tbody>
							<?php foreach ( $all_continents as $c_row ) : ?>
								<tr>
									<td><strong><?php echo esc_html( (string) $c_row['name'] ); ?></strong></td>
									<td><?php echo esc_html( (string) ( $c_row['sort_order'] ?? 0 ) ); ?></td>
									<td><span class="eemts-adm-pill <?php echo ! empty( $c_row['is_active'] ) ? 'eemts-adm-pill-green' : 'eemts-adm-pill-neutral'; ?>"><?php echo ! empty( $c_row['is_active'] ) ? 'Active' : 'Inactive'; ?></span></td>
									<td style="white-space:nowrap;">
										<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0;">
											<input type="hidden" name="action" value="eemts_toggle_entity">
											<input type="hidden" name="entity" value="continent">
											<input type="hidden" name="id" value="<?php echo esc_attr( (string) $c_row['id'] ); ?>">
											<input type="hidden" name="active" value="<?php echo ! empty( $c_row['is_active'] ) ? '0' : '1'; ?>">
											<?php wp_nonce_field( 'eemts_toggle_entity_nonce' ); ?>
											<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm"><?php echo ! empty( $c_row['is_active'] ) ? 'Deactivate' : 'Activate'; ?></button>
										</form>
									</td>
								</tr>
							<?php endforeach; ?>
						</tbody>
					</table>
				</div>
			</div>

			<div class="eemts-adm-card" style="margin-bottom:0;">
				<div class="eemts-adm-card-head">
					<h3 class="eemts-adm-card-title">Regions (<?php echo esc_html( (string) count( $all_regions ) ); ?>)</h3>
				</div>
				<div class="eemts-adm-table-wrap">
					<table class="eemts-adm-table">
						<thead>
							<tr>
								<th>Region</th>
								<th>Continent</th>
								<th>Status</th>
								<th>Action</th>
							</tr>
						</thead>
						<tbody>
							<?php foreach ( $all_regions as $r_row ) : ?>
								<tr>
									<td><strong><?php echo esc_html( (string) $r_row['name'] ); ?></strong></td>
									<td><?php echo esc_html( (string) $r_row['continent_name'] ); ?></td>
									<td><span class="eemts-adm-pill <?php echo ! empty( $r_row['is_active'] ) ? 'eemts-adm-pill-green' : 'eemts-adm-pill-neutral'; ?>"><?php echo ! empty( $r_row['is_active'] ) ? 'Active' : 'Inactive'; ?></span></td>
									<td style="white-space:nowrap;">
										<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0;">
											<input type="hidden" name="action" value="eemts_toggle_entity">
											<input type="hidden" name="entity" value="region">
											<input type="hidden" name="id" value="<?php echo esc_attr( (string) $r_row['id'] ); ?>">
											<input type="hidden" name="active" value="<?php echo ! empty( $r_row['is_active'] ) ? '0' : '1'; ?>">
											<?php wp_nonce_field( 'eemts_toggle_entity_nonce' ); ?>
											<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm"><?php echo ! empty( $r_row['is_active'] ) ? 'Deactivate' : 'Activate'; ?></button>
										</form>
									</td>
								</tr>
							<?php endforeach; ?>
						</tbody>
					</table>
				</div>
			</div>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<h3 class="eemts-adm-card-title">Configured Nations (<?php echo esc_html( (string) count( $all_nations ) ); ?>)</h3>
			</div>
			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table">
					<thead>
						<tr>
							<th>Continent</th>
							<th>Region</th>
							<th>Nation</th>
							<th>ISO-3</th>
							<th>National Director</th>
							<th>Nat. Comms Coord.</th>
							<th>Actions</th>
						</tr>
					</thead>
					<tbody>
						<?php foreach ( $all_nations as $fn ) : ?>
							<?php $n_flag = WorldNations::get_flag( (string) $fn['name'] ); ?>
							<tr>
								<td><?php echo esc_html( (string) $fn['continent_name'] ); ?></td>
								<td><?php echo esc_html( (string) $fn['region_name'] ); ?></td>
								<td><strong><?php echo esc_html( $n_flag . ' ' . $fn['name'] ); ?></strong></td>
								<td><span class="eemts-adm-pill eemts-adm-pill-neutral"><?php echo esc_html( (string) $fn['iso_code'] ); ?></span></td>
								<td><?php echo esc_html( $fn['nd_name'] ?: '—' ); ?><div style="font-size:11.5px;color:#5f686d;"><?php echo esc_html( (string) $fn['nd_email'] ); ?></div></td>
								<td><?php echo esc_html( $fn['coord_name'] ?: '—' ); ?><div style="font-size:11.5px;color:#5f686d;"><?php echo esc_html( (string) $fn['coord_email'] ); ?></div></td>
								<td style="white-space:nowrap;">
									<a class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography&edit_nation=' . (int) $fn['id'] ) ); ?>">Edit</a>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0;">
										<input type="hidden" name="action" value="eemts_toggle_entity">
										<input type="hidden" name="entity" value="nation">
										<input type="hidden" name="id" value="<?php echo esc_attr( (string) $fn['id'] ); ?>">
										<input type="hidden" name="active" value="<?php echo ! empty( $fn['is_active'] ) ? '0' : '1'; ?>">
										<?php wp_nonce_field( 'eemts_toggle_entity_nonce' ); ?>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm"><?php echo ! empty( $fn['is_active'] ) ? 'Deactivate' : 'Activate'; ?></button>
									</form>
								</td>
							</tr>
						<?php endforeach; ?>
					</tbody>
				</table>
			</div>
		</div>

		<!-- Tier 4 Local Church Profiles -->
		<div style="margin-top:20px;">
			<div class="eemts-adm-card" style="margin-bottom:0;">
				<h3 class="eemts-adm-card-title" style="margin-bottom:12px;">Add Local Church Profile (Tier 6)</h3>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="eemts_save_church">
					<?php wp_nonce_field( 'eemts_save_church_nonce' ); ?>
					<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
						<div>
							<label for="eemts-adm-f-nation_id" class="eemts-adm-label">Nation *</label>
							<select id="eemts-adm-f-nation_id" name="nation_id" class="eemts-adm-select" required>
								<?php foreach ( $flat_nations as $fn ) : ?>
									<option value="<?php echo esc_attr( (string) $fn['id'] ); ?>"><?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
								<?php endforeach; ?>
							</select>
						</div>
						<div>
							<label for="eemts-adm-f-name-3" class="eemts-adm-label">Local Church Name *</label>
							<input id="eemts-adm-f-name-3" type="text" name="name" class="eemts-adm-input" placeholder="e.g. Grace Community Church" required>
						</div>
					</div>
					<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
						<div>
							<label for="eemts-adm-f-city_town" class="eemts-adm-label">City / Town</label>
							<input id="eemts-adm-f-city_town" type="text" name="city_town" class="eemts-adm-input" placeholder="e.g. Kampala">
						</div>
						<div>
							<label for="eemts-adm-f-coord_name-2" class="eemts-adm-label">Local Coordinator</label>
							<input id="eemts-adm-f-coord_name-2" type="text" name="coord_name" class="eemts-adm-input" placeholder="Optional">
						</div>
					</div>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Local Church</button>
				</form>
			</div>
		</div>

		<script>
		jQuery(function($){
			$('#eemts_adm_world_nation').on('change', function(){
				var opt = $(this).find('option:selected');
				$('#eemts_adm_iso3').val(opt.data('iso3') || '');
				var cont = opt.data('continent');
				if (cont) {
					$('#eemts_adm_continent option').each(function(){
						if ($(this).data('cname') === cont) {
							$('#eemts_adm_continent').val($(this).val());
						}
					});
				}
			});
		});
		</script>
		<?php
	}
}
