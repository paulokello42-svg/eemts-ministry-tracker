<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Programs\ProgramRegistry;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Programs & Materials" tab inside WP Admin -> EEMTS.
 */
class ProgramsTab {

	/**
	 * @param array<int, object> $programs
	 */
	public static function render( array $programs ): void {
		global $wpdb;
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin edit-item selection parameter.
		$edit_prog_id = isset( $_GET['edit_program'] ) ? absint( wp_unslash( $_GET['edit_program'] ) ) : 0;
		$edit_prog    = $edit_prog_id > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE id = %d", $edit_prog_id ) ) : null;
		$ep_data      = $edit_prog ? ( json_decode( (string) $edit_prog->data_collection_config, true ) ?: [] ) : [];
		$ep_story     = $edit_prog ? ( json_decode( (string) $edit_prog->story_collection_config, true ) ?: [] ) : [];
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">Programs &amp; Materials</h2>
				<p class="eemts-adm-page-desc">Configure Evangelism Explosion training programs, custom material names, per-trainee ratios, and story requirements.</p>
			</div>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title"><?php echo $edit_prog ? 'Edit Program: ' . esc_html( (string) $edit_prog->name ) : 'Add or Update Training Program'; ?></h3>
					<p class="eemts-adm-card-sub">Matching an existing Code Prefix updates that program automatically.</p>
				</div>
				<?php if ( $edit_prog ) : ?>
					<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=programs' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Cancel Edit</a>
				<?php endif; ?>
			</div>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_program">
				<input type="hidden" name="edit_program_id" value="<?php echo $edit_prog ? (int) $edit_prog->id : 0; ?>">
				<?php wp_nonce_field( 'eemts_save_program_nonce' ); ?>

				<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" for="prog_name">Program Name *</label>
						<input type="text" id="prog_name" name="name" class="eemts-adm-input" placeholder="e.g. Hope for Kids, Classic EE, XEE®" value="<?php echo esc_attr( $edit_prog ? (string) $edit_prog->name : '' ); ?>" required>
					</div>
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" for="prog_prefix">Code Prefix *</label>
						<input type="text" id="prog_prefix" name="code_prefix" class="eemts-adm-input" placeholder="HFK" maxlength="12" value="<?php echo esc_attr( $edit_prog ? (string) $edit_prog->code_prefix : '' ); ?>" required>
					</div>
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" for="prog_cat">Target Audience *</label>
						<select id="prog_cat" name="category" class="eemts-adm-select">
							<?php foreach ( ProgramRegistry::CATEGORIES as $ck => $cinfo ) : ?>
								<option value="<?php echo esc_attr( $ck ); ?>" <?php selected( $edit_prog ? (string) $edit_prog->category : 'adult', $ck ); ?>><?php echo esc_html( $cinfo['label'] ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>
				</div>

				<div class="eemts-adm-field">
					<label class="eemts-adm-label" for="prog_logo">Program Logo</label>
					<div class="eemts-adm-input-row">
						<input type="url" id="prog_logo" name="logo_url" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $edit_prog ? (string) $edit_prog->logo_url : '' ); ?>" placeholder="https://...">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="prog_logo" data-preview="prev_prog_logo">Upload / Select Logo</button>
					</div>
					<div id="prev_prog_logo" class="eemts-adm-preview-box">
						<?php if ( $edit_prog && ! empty( $edit_prog->logo_url ) ) : ?><img src="<?php echo esc_url( (string) $edit_prog->logo_url ); ?>" alt="Program Logo"><?php endif; ?>
					</div>
				</div>

				<div class="eemts-adm-field">
					<label class="eemts-adm-label" for="prog_desc">Short Description</label>
					<textarea id="prog_desc" name="description" rows="2" class="eemts-adm-textarea"><?php echo esc_textarea( $edit_prog ? (string) $edit_prog->description : '' ); ?></textarea>
				</div>

				<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-primary_material_name" class="eemts-adm-label">Primary Material Name &amp; Qty / Trainee</label>
						<div class="eemts-adm-input-row">
							<input id="eemts-adm-f-primary_material_name" type="text" name="primary_material_name" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( (string) ( $ep_data['primary_material_name'] ?? "Teacher's Book (TB)" ) ); ?>" required>
							<input type="number" step="0.1" min="0" name="primary_per_trainee" aria-label="Primary material quantity per trainee" class="eemts-adm-input" style="width:90px;" value="<?php echo esc_attr( (string) ( $ep_data['primary_per_trainee'] ?? 1 ) ); ?>">
						</div>
					</div>
					<div class="eemts-adm-field">
						<label for="ep_sec_mat" class="eemts-adm-label">Secondary Material Name &amp; Qty / Trainee</label>
						<div class="eemts-adm-input-row">
							<input type="text" id="ep_sec_mat" name="secondary_material_name" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( (string) ( $ep_data['secondary_material_name'] ?? 'Activity Book (AB)' ) ); ?>">
							<input type="number" step="0.1" min="0" id="ep_sec_ratio" name="secondary_per_trainee" aria-label="Secondary material quantity per trainee" class="eemts-adm-input" style="width:90px;" value="<?php echo esc_attr( (string) ( $ep_data['secondary_per_trainee'] ?? 1 ) ); ?>">
						</div>
					</div>
					<div class="eemts-adm-field" style="grid-column:1 / -1;">
						<label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;">
							<input type="checkbox" id="ep_single_book" name="single_book_only" value="1" <?php checked( ! empty( $ep_data['single_book_only'] ) || ( isset( $ep_data['secondary_per_trainee'] ) && (float) $ep_data['secondary_per_trainee'] <= 0.0 ) ); ?>>
							<span><strong>Single-Book Program</strong> (uses only one book—e.g. <strong>Share Your Faith</strong>—instead of separate teacher &amp; student books)</span>
						</label>
						<script>
						(function(){
							var cb = document.getElementById('ep_single_book');
							var sec = document.getElementById('ep_sec_mat');
							var secR = document.getElementById('ep_sec_ratio');
							function syncSB(){
								if (!cb || !sec) return;
								sec.disabled = cb.checked;
								if (secR) secR.disabled = cb.checked;
								if (cb.checked) { sec.value = ''; if (secR) secR.value = '0'; }
							}
						if (cb) { cb.addEventListener('change', syncSB); syncSB(); }
						})();
						</script>
					</div>
				</div>

				<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
					<div class="eemts-adm-field">
						<label class="eemts-adm-label" id="eemts-adm-story-rules-lbl">Story Rules</label>
						<div class="eemts-adm-input-row" role="group" aria-labelledby="eemts-adm-story-rules-lbl">
							<label style="font-size:13px;"><input type="checkbox" name="require_media" value="1" <?php checked( ! isset( $ep_story['require_media'] ) || ! empty( $ep_story['require_media'] ) ); ?>> Require Photo/Media</label>
							<span style="margin-left:10px;font-size:13px;">Min Words:</span>
							<input type="number" name="min_words" aria-label="Minimum words per story" value="<?php echo esc_attr( (string) ( $ep_story['min_words'] ?? 60 ) ); ?>" min="0" class="eemts-adm-input" style="width:84px;">
						</div>
					</div>
				</div>

				<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary"><?php echo $edit_prog ? 'Update Program' : 'Save Training Program'; ?></button>
			</form>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title">Configured Programs (<?php echo esc_html( (string) count( $programs ) ); ?>)</h3>
				</div>
			</div>
			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table">
					<thead>
						<tr>
							<th>Prefix</th>
							<th>Program Name</th>
							<th>Category</th>
							<th>Primary Material</th>
							<th>Secondary Material</th>
							<th>Status</th>
							<th>Actions</th>
						</tr>
					</thead>
					<tbody>
						<?php foreach ( $programs as $p ) :
							$d_cfg = json_decode( (string) $p->data_collection_config, true ) ?: [];
						?>
							<tr>
								<td><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( (string) $p->code_prefix ); ?></span></td>
								<td><strong><?php echo esc_html( (string) $p->name ); ?></strong></td>
								<td><?php echo esc_html( ucfirst( (string) $p->category ) ); ?></td>
								<td><?php echo esc_html( (string) ( $d_cfg['primary_material_name'] ?? "Teacher's Book" ) ); ?> <small style="color:#7b858b;">(<?php echo esc_html( (string) ( $d_cfg['primary_per_trainee'] ?? 1 ) ); ?>x)</small></td>
								<td><?php if ( ! empty( $d_cfg['single_book_only'] ) || ( isset( $d_cfg['secondary_per_trainee'] ) && (float) $d_cfg['secondary_per_trainee'] <= 0.0 ) ) : ?><span class="eemts-adm-pill eemts-adm-pill-neutral">Single-Book</span><?php else : ?><?php echo esc_html( (string) ( $d_cfg['secondary_material_name'] ?? 'Activity Book' ) ); ?> <small style="color:#7b858b;">(<?php echo esc_html( (string) ( $d_cfg['secondary_per_trainee'] ?? 1 ) ); ?>x)</small><?php endif; ?></td>
								<td><span class="eemts-adm-pill <?php echo $p->is_active ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'; ?>"><?php echo $p->is_active ? 'Active' : 'Inactive'; ?></span></td>
								<td style="white-space:nowrap;">
									<a class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=programs&edit_program=' . (int) $p->id ) ); ?>">Edit</a>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0;">
										<input type="hidden" name="action" value="eemts_toggle_entity">
										<input type="hidden" name="entity" value="program">
										<input type="hidden" name="id" value="<?php echo esc_attr( (string) $p->id ); ?>">
										<input type="hidden" name="active" value="<?php echo $p->is_active ? '0' : '1'; ?>">
										<?php wp_nonce_field( 'eemts_toggle_entity_nonce' ); ?>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm"><?php echo $p->is_active ? 'Deactivate' : 'Activate'; ?></button>
									</form>
								</td>
							</tr>
						<?php endforeach; ?>
					</tbody>
				</table>
			</div>
		</div>
		<?php
	}
}
