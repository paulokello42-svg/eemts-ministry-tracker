<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;
use EEMTS\Geography\WorldNations;
use EEMTS\I18n\Translator;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Program Material Stock" tab inside WP Admin -> EEMTS.
 */
class InventoryTab {

	/**
	 * @param array<int, object>               $programs
	 * @param array<int, array<string, mixed>> $flat_nations
	 */
	public static function render( array $programs, array $flat_nations ): void {
		global $wpdb;
		$inv_rows = $wpdb->get_results(
			"SELECT inv.*, n.name AS nation_name, p.name AS program_name
			 FROM {$wpdb->prefix}eemts_inventory inv
			 INNER JOIN {$wpdb->prefix}eemts_nations n ON inv.nation_id = n.id
			 INNER JOIN {$wpdb->prefix}eemts_programs p ON inv.program_id = p.id
			 ORDER BY n.name ASC, p.name ASC"
		);
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">Program Material Stock</h2>
				<p class="eemts-adm-page-desc">Allocate initial primary and secondary training materials per nation, program, and language.</p>
			</div>
		</div>

		<?php
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin cleanup summary notice parameter.
		if ( isset( $_GET['purged'] ) ) :
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin cleanup summary notice parameter.
			$purged_count = absint( wp_unslash( $_GET['purged'] ) );
		?>
			<div class="eemts-adm-alert eemts-adm-alert-success">
				<strong>Stock Ledger Cleaned:</strong> Removed <?php echo esc_html( (string) $purged_count ); ?> zero-stock / non-applicable / <code>CURR</code> row(s) and normalized language labels. Nations with zero stock have been removed until added via setup or manual allocation.
			</div>
		<?php endif; ?>

		<div class="eemts-adm-card">
			<h3 class="eemts-adm-card-title" style="margin-bottom:16px;">Allocate / Update Initial Stock</h3>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_inventory">
				<?php wp_nonce_field( 'eemts_save_inventory_nonce' ); ?>
				<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
					<div>
						<label for="eemts-adm-f-nation_id-2" class="eemts-adm-label">Nation *</label>
						<select id="eemts-adm-f-nation_id-2" name="nation_id" class="eemts-adm-select" required>
							<?php foreach ( $flat_nations as $fn ) : ?>
								<option value="<?php echo esc_attr( (string) $fn['id'] ); ?>"><?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>
					<div>
						<label for="eemts-adm-f-program_id" class="eemts-adm-label">Training Program *</label>
						<select id="eemts-adm-f-program_id" name="program_id" class="eemts-adm-select" required>
							<?php foreach ( $programs as $p ) : ?>
								<option value="<?php echo esc_attr( (string) $p->id ); ?>"><?php echo esc_html( (string) $p->name ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>
					<div>
						<label for="eemts-adm-f-material_type" class="eemts-adm-label">Material Type *</label>
						<select id="eemts-adm-f-material_type" name="material_type" class="eemts-adm-select" required>
							<option value="TB">Primary Material (Teacher's Book / Guide)</option>
							<option value="AB" selected>Secondary Material (Activity Book / Workbook)</option>
						</select>
					</div>
				</div>
				<div class="eemts-adm-grid-2" style="margin-bottom:18px;">
					<div>
						<label for="eemts-adm-f-language" class="eemts-adm-label">Language *</label>
						<select id="eemts-adm-f-language" name="language" class="eemts-adm-select" required>
							<?php foreach ( Translator::get_all_ministry_languages() as $grp_lbl => $lang_list ) : ?>
								<optgroup label="<?php echo esc_attr( $grp_lbl ); ?>">
									<?php foreach ( $lang_list as $l_opt ) : ?>
										<option value="<?php echo esc_attr( $l_opt ); ?>" <?php selected( 'English (US)', $l_opt ); ?>><?php echo esc_html( $l_opt ); ?></option>
									<?php endforeach; ?>
								</optgroup>
							<?php endforeach; ?>
						</select>
					</div>
					<div>
						<label for="eemts-adm-f-init_qty" class="eemts-adm-label">Initial Stock Quantity *</label>
						<input id="eemts-adm-f-init_qty" type="number" name="init_qty" class="eemts-adm-input" min="0" value="500" required>
					</div>
				</div>
				<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Stock Allocation</button>
			</form>
		</div>

		<div class="eemts-adm-card">
			<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
				<h3 class="eemts-adm-card-title" style="margin:0;">Current Stock Ledger (<?php echo esc_html( (string) count( (array) $inv_rows ) ); ?>)</h3>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_cleanup_zero_inventory">
					<?php wp_nonce_field( 'eemts_cleanup_zero_inventory_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" title="Removes all 0-stock rows, zero-stock nations, and CURR-prefixed rows while normalizing INIT language labels">
						<?php AdminMenu::the_icon( 'sparkles', 'eemts-adm-icon-xs' ); ?>
						<span>Clean Up 0-Stock &amp; CURR Rows</span>
					</button>
				</form>
			</div>
			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table">
					<thead><tr><th>Nation</th><th>Program</th><th>Type</th><th>Language</th><th>Initial Qty</th></tr></thead>
					<tbody>
						<?php if ( empty( $inv_rows ) ) : ?>
							<tr><td colspan="5" style="text-align:center;color:#5f686d;">No stock allocations recorded yet.</td></tr>
						<?php else : ?>
							<?php foreach ( (array) $inv_rows as $ir ) : ?>
								<tr>
									<td><strong><?php echo esc_html( WorldNations::get_flag( (string) $ir->nation_name ) . ' ' . $ir->nation_name ); ?></strong></td>
									<td><?php echo esc_html( (string) $ir->program_name ); ?></td>
									<td><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( (string) $ir->material_type ); ?></span></td>
									<td><?php echo esc_html( (string) $ir->language ); ?></td>
									<td><strong><?php echo esc_html( number_format_i18n( (int) $ir->init_qty ) ); ?></strong></td>
								</tr>
							<?php endforeach; ?>
						<?php endif; ?>
					</tbody>
				</table>
			</div>
		</div>
		<?php
	}
}
