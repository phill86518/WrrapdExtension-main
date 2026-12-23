<?php
/**
 * Plugin Name: Wrrapd JoyRiders Portal (MU)
 * Description: JoyRider (courier) application + onboarding on apply.wrrapd.com /drive and pros.wrrapd.com /driver-onboarding. Parallel to WrapStars.
 * Author: Wrrapd
 *
 * Install alongside WrapStars MU-plugins on the dedicated apply/pros WordPress:
 *   wp-content/mu-plugins/wrrapd-drivers.php
 *   wp-content/mu-plugins/wrrapd-drivers-apply.php
 *   wp-content/mu-plugins/wrrapd-drivers-apply.js
 *   wp-content/mu-plugins/wrrapd-drivers-ops-api.php
 *   wp-content/mu-plugins/wrrapd-drivers.css
 *
 * @package WrrapdDrivers
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$wrrapd_esign = dirname( __FILE__ ) . '/wrrapd-esign-agreements.php';
if ( file_exists( $wrrapd_esign ) ) {
	require_once $wrrapd_esign;
}
if ( ! function_exists( 'wrrapd_onboarding_login_url' ) ) {
	$wrrapd_ob_login = dirname( __FILE__ ) . '/wrrapd-onboarding-login.php';
	if ( is_readable( $wrrapd_ob_login ) ) {
		require_once $wrrapd_ob_login;
	}
}

define( 'WRRAPD_DRIVERS_BUILD', '2026-10-03-backup-buddy' );
define( 'WRRAPD_DRIVERS_INVITE_TTL_DAYS', 15 );
define( 'WRRAPD_DRIVERS_CPT', 'wrrapd_driver_app' );

/** Reuse WrapStars host helpers when present; otherwise local defaults. */
function wrrapd_drivers_apply_host() {
	if ( function_exists( 'wrrapd_wrapstars_apply_host' ) ) {
		return wrrapd_wrapstars_apply_host();
	}
	if ( defined( 'WRRAPD_WRAPSTARS_APPLY_HOST' ) && WRRAPD_WRAPSTARS_APPLY_HOST !== '' ) {
		return strtolower( (string) WRRAPD_WRAPSTARS_APPLY_HOST );
	}
	return 'apply.wrrapd.com';
}

function wrrapd_drivers_pros_host() {
	if ( function_exists( 'wrrapd_wrapstars_pros_host' ) ) {
		return wrrapd_wrapstars_pros_host();
	}
	if ( defined( 'WRRAPD_WRAPSTARS_PROS_HOST' ) && WRRAPD_WRAPSTARS_PROS_HOST !== '' ) {
		return strtolower( (string) WRRAPD_WRAPSTARS_PROS_HOST );
	}
	return 'pros.wrrapd.com';
}

function wrrapd_drivers_current_host() {
	$host = isset( $_SERVER['HTTP_HOST'] ) ? strtolower( (string) $_SERVER['HTTP_HOST'] ) : '';
	return preg_replace( '/:\d+$/', '', $host );
}

function wrrapd_drivers_force_enable() {
	return ( defined( 'WRRAPD_WRAPSTARS_FORCE_ENABLE' ) && WRRAPD_WRAPSTARS_FORCE_ENABLE )
		|| ( defined( 'WRRAPD_DRIVERS_FORCE_ENABLE' ) && WRRAPD_DRIVERS_FORCE_ENABLE );
}

function wrrapd_drivers_is_apply_host() {
	if ( function_exists( 'wrrapd_wrapstars_is_apply_host' ) ) {
		return wrrapd_wrapstars_is_apply_host();
	}
	return wrrapd_drivers_current_host() === wrrapd_drivers_apply_host() || wrrapd_drivers_force_enable();
}

function wrrapd_drivers_is_pros_host() {
	if ( function_exists( 'wrrapd_wrapstars_is_pros_host' ) ) {
		return wrrapd_wrapstars_is_pros_host();
	}
	return wrrapd_drivers_current_host() === wrrapd_drivers_pros_host() || wrrapd_drivers_force_enable();
}

function wrrapd_drivers_is_portal_host() {
	return wrrapd_drivers_is_apply_host() || wrrapd_drivers_is_pros_host() || wrrapd_drivers_force_enable();
}

function wrrapd_drivers_unified_host() {
	return wrrapd_drivers_apply_host() === wrrapd_drivers_pros_host();
}

if ( ! wrrapd_drivers_is_portal_host() ) {
	return;
}

$wrrapd_drv_apply = dirname( __FILE__ ) . '/wrrapd-drivers-apply.php';
if ( is_readable( $wrrapd_drv_apply ) ) {
	require_once $wrrapd_drv_apply;
}
$wrrapd_drv_ops = dirname( __FILE__ ) . '/wrrapd-drivers-ops-api.php';
if ( is_readable( $wrrapd_drv_ops ) ) {
	require_once $wrrapd_drv_ops;
}

function wrrapd_drivers_onboarding_steps() {
	return array(
		'welcome'     => 'Welcome & Overview',
		'agreement'   => 'Contractor Agreements',
		'policies'    => 'Policies & Safety',
		'w9'          => 'W-9 Tax Form',
		'tax_1099'    => '1099 & Tax Acknowledgments',
		'bank_payout' => 'Connect Bank / Payouts',
		'background'  => 'Background Check',
		'insurance'   => 'Vehicle Insurance',
		'identity'    => 'Identity & License',
		'orientation' => 'Orientation & Quiz',
		'activation'  => 'App Download & Final Review',
	);
}

function wrrapd_drivers_next_onboarding_step( $step ) {
	$steps = array_keys( wrrapd_drivers_onboarding_steps() );
	$idx   = array_search( $step, $steps, true );
	if ( $idx === false || ! isset( $steps[ $idx + 1 ] ) ) {
		return 'activation';
	}
	return $steps[ $idx + 1 ];
}

add_action( 'init', 'wrrapd_drivers_register_cpt' );
add_action( 'init', 'wrrapd_drivers_register_roles' );
add_action( 'init', 'wrrapd_drivers_maybe_handle_posts', 6 );
add_action( 'admin_menu', 'wrrapd_drivers_admin_menu' );
add_action( 'wp_enqueue_scripts', 'wrrapd_drivers_enqueue_assets', 20 );
add_action( 'template_redirect', 'wrrapd_drivers_host_routing', 2 );
add_action( 'admin_init', 'wrrapd_drivers_block_driver_wp_admin' );
add_filter( 'login_redirect', 'wrrapd_drivers_login_redirect', 11, 3 );
add_filter( 'body_class', 'wrrapd_drivers_body_class' );

add_shortcode( 'wrrapd_driver_landing', 'wrrapd_drivers_shortcode_landing' );
add_shortcode( 'wrrapd_driver_apply', 'wrrapd_drivers_shortcode_apply' );
add_shortcode( 'wrrapd_driver_thankyou', 'wrrapd_drivers_shortcode_thankyou' );
add_shortcode( 'wrrapd_driver_login', 'wrrapd_drivers_shortcode_login' );
add_shortcode( 'wrrapd_driver_onboarding', 'wrrapd_drivers_shortcode_onboarding' );
add_shortcode( 'wrrapd_driver_decline', 'wrrapd_drivers_shortcode_decline' );
add_shortcode( 'wrrapd_driver_profile', 'wrrapd_drivers_shortcode_profile' );
add_filter( 'the_content', 'wrrapd_drivers_force_thankyou_content', 999 );
add_filter( 'elementor/frontend/the_content', 'wrrapd_drivers_force_thankyou_content', 999 );

/**
 * Dedicated JoyRider confirmation — do not let a mis-set WP/Elementor page show the landing.
 *
 * @param string $content Existing page content.
 * @return string
 */
function wrrapd_drivers_force_thankyou_content( $content ) {
	if ( is_admin() || ! wrrapd_drivers_is_portal_host() ) {
		return $content;
	}
	// Existing WP page: ID 65, title "JoyRider Thank You", permalink /drive/driver-thank-you/.
	if ( is_page( 65 ) || is_page( 'driver-thank-you' ) ) {
		return do_shortcode( '[wrrapd_driver_thankyou]' );
	}
	$uri  = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '/';
	$path = '/' . trim( (string) strtok( $uri, '?' ), '/' );
	if ( preg_match( '#^/(drive/driver-thank-you|drive/thank-you|driver/driver-thank-you|driver-thank-you)(/|$)#', $path ) ) {
		return do_shortcode( '[wrrapd_driver_thankyou]' );
	}
	// JoyRider profile — no WP page content needed; the path alone renders it.
	if ( preg_match( '#^/(drive/driver-profile|drive/profile|driver-profile)(/|$)#', $path ) && is_main_query() ) {
		return do_shortcode( '[wrrapd_driver_profile]' );
	}
	return $content;
}

/**
 * /drive/driver-profile/ needs no WordPress page: on a 404 for that path we render a
 * minimal themed document around the profile shortcode (wp_head/wp_footer still run).
 */
function wrrapd_drivers_virtual_profile_page() {
	if ( is_admin() || ! wrrapd_drivers_is_portal_host() || ! is_404() ) {
		return;
	}
	$uri  = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '/';
	$path = '/' . trim( (string) strtok( $uri, '?' ), '/' );
	if ( ! preg_match( '#^/(drive/driver-profile|drive/profile|driver-profile)(/|$)#', $path ) ) {
		return;
	}
	status_header( 200 );
	nocache_headers();
	?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>JoyRider profile · Wrrapd</title>
<?php wp_head(); ?>
</head>
<body <?php body_class( 'wrrapd-virtual-page' ); ?>>
<?php wp_body_open(); ?>
<main class="wrrapd-virtual-page__main"><?php echo do_shortcode( '[wrrapd_driver_profile]' ); ?></main>
<?php wp_footer(); ?>
</body>
</html>
	<?php
	exit;
}
add_action( 'template_redirect', 'wrrapd_drivers_virtual_profile_page', 5 );

function wrrapd_drivers_apply_url( $path = '/' ) {
	$path = '/' . ltrim( (string) $path, '/' );
	return 'https://' . wrrapd_drivers_apply_host() . $path;
}

function wrrapd_drivers_pros_url( $path = '/' ) {
	$path = '/' . ltrim( (string) $path, '/' );
	return 'https://' . wrrapd_drivers_pros_host() . $path;
}

function wrrapd_drivers_portal_login_url( $redirect = '', $greet = '' ) {
	if ( function_exists( 'wrrapd_onboarding_login_url' ) ) {
		if ( $redirect === '' ) {
			$redirect = wrrapd_drivers_pros_url( '/driver-onboarding/' );
		}
		return wrrapd_onboarding_login_url( $redirect, $greet );
	}
	$url = wrrapd_drivers_apply_url( '/onboarding/' );
	if ( $redirect !== '' ) {
		$url = add_query_arg( 'redirect_to', $redirect, $url );
	}
	$greet = trim( (string) $greet );
	if ( $greet !== '' && strcasecmp( $greet, 'there' ) !== 0 ) {
		$url = add_query_arg( 'greet', $greet, $url );
	}
	return $url;
}

/** Post-activation JoyRider role portal login. */
function wrrapd_drivers_role_portal_login_url( $redirect = '' ) {
	$url = wrrapd_drivers_apply_url( '/drive/driver-login/' );
	if ( $redirect !== '' ) {
		$url = add_query_arg( 'redirect_to', $redirect, $url );
	}
	return $url;
}

function wrrapd_drivers_onboarding_step_url( $step ) {
	$paths = array(
		'welcome'     => '/driver-onboarding/',
		'agreement'   => '/driver-onboarding/driver-agreement/',
		'policies'    => '/driver-onboarding/driver-policies/',
		'orientation' => '/driver-onboarding/driver-orientation/',
		'background'  => '/driver-onboarding/driver-background/',
		'insurance'   => '/driver-onboarding/35-driver-insurance/',
		'identity'    => '/driver-onboarding/driver-identity/',
		'w9'          => '/driver-onboarding/driver-w-9/',
		'tax_1099'    => '/driver-onboarding/driver-tax-1099/',
		'bank_payout' => '/driver-onboarding/driver-bank-payout/',
		'activation'  => '/driver-onboarding/driver-activation/',
	);
	$path = $paths[ $step ] ?? '/driver-onboarding/';
	return wrrapd_drivers_pros_url( $path );
}

/**
 * Post-activation JoyRider app (Cloud Run, host-routed to /courier).
 * Override with WRRAPD_COURIER_APP_URL in wp-config.php.
 */
function wrrapd_drivers_courier_app_url() {
	if ( defined( 'WRRAPD_COURIER_APP_URL' ) && WRRAPD_COURIER_APP_URL !== '' ) {
		return rtrim( (string) WRRAPD_COURIER_APP_URL, '/' );
	}
	return 'https://joyrider.wrrapd.com';
}

/** JoyRider profile page on the apply/pros WordPress. */
function wrrapd_drivers_profile_url() {
	return wrrapd_drivers_apply_url( '/drive/driver-profile/' );
}

function wrrapd_drivers_register_roles() {
	$labels = array(
		'driver_applicant' => 'JoyRider Applicant',
		'driver_approved'  => 'JoyRider Approved',
		'driver_declined'  => 'JoyRider Declined Offer',
		'driver_active'    => 'JoyRider Active',
	);
	global $wp_roles;
	if ( ! isset( $wp_roles ) ) {
		$wp_roles = new WP_Roles();
	}
	foreach ( $labels as $slug => $label ) {
		if ( ! get_role( $slug ) ) {
			add_role( $slug, $label, array( 'read' => true ) );
			continue;
		}
		// Safe label pass: rename display name only (slug stays driver_*).
		if ( isset( $wp_roles->roles[ $slug ] ) ) {
			$wp_roles->roles[ $slug ]['name'] = $label;
			$wp_roles->role_names[ $slug ]    = $label;
		}
	}
	update_option( $wp_roles->role_key, $wp_roles->roles );
}

function wrrapd_drivers_user_has_role( $user_id, $role ) {
	$user = get_userdata( $user_id );
	return $user && in_array( $role, (array) $user->roles, true );
}

function wrrapd_drivers_set_user_role( $user_id, $role ) {
	$user = new WP_User( $user_id );
	$user->set_role( $role );
}

/**
 * Once Command Center approves onboarding (status active) the onboarding portal is closed for
 * that JoyRider — they use joyrider.wrrapd.com from then on. Command Center can temporarily
 * reopen it (meta onboarding_reopened = 1) for the rare re-sign / re-upload case.
 *
 * @return bool
 */
function wrrapd_drivers_onboarding_closed_for_user( $user_id ) {
	static $cache = array();
	$user_id = (int) $user_id;
	if ( isset( $cache[ $user_id ] ) ) {
		return $cache[ $user_id ];
	}
	$closed = false;
	$app    = wrrapd_drivers_get_application_by_user( $user_id );
	if ( $app ) {
		$closed = (string) wrrapd_drivers_get_meta( $app->ID, 'status' ) === 'active'
			&& (string) wrrapd_drivers_get_meta( $app->ID, 'onboarding_reopened' ) !== '1';
	}
	$cache[ $user_id ] = $closed;
	return $closed;
}

/** Sign the user out everywhere on this WordPress (all devices). */
function wrrapd_drivers_destroy_user_sessions( $user_id ) {
	$user_id = (int) $user_id;
	if ( $user_id <= 0 || ! class_exists( 'WP_Session_Tokens' ) ) {
		return;
	}
	WP_Session_Tokens::get_instance( $user_id )->destroy_all();
}

function wrrapd_drivers_is_onboarding_eligible_user( $user_id ) {
	$has_role = wrrapd_drivers_user_has_role( $user_id, 'driver_approved' )
		|| wrrapd_drivers_user_has_role( $user_id, 'driver_active' );
	if ( ! $has_role ) {
		return false;
	}
	return ! wrrapd_drivers_onboarding_closed_for_user( $user_id );
}

function wrrapd_drivers_is_driver_user( $user_id ) {
	foreach ( array( 'driver_applicant', 'driver_approved', 'driver_declined', 'driver_active' ) as $role ) {
		if ( wrrapd_drivers_user_has_role( $user_id, $role ) ) {
			return true;
		}
	}
	return false;
}

function wrrapd_drivers_register_cpt() {
	register_post_type(
		WRRAPD_DRIVERS_CPT,
		array(
			'labels'          => array(
				'name'          => 'JoyRider Applications',
				'singular_name' => 'JoyRider Application',
			),
			'public'          => false,
			'show_ui'         => true,
			'show_in_menu'    => false,
			'capability_type' => 'post',
			'map_meta_cap'    => true,
			'supports'        => array( 'title' ),
			'has_archive'     => false,
		)
	);
}

function wrrapd_drivers_get_meta( $post_id, $key, $default = '' ) {
	$val = get_post_meta( $post_id, '_wrrapd_drv_' . $key, true );
	return $val !== '' && $val !== false ? $val : $default;
}

function wrrapd_drivers_set_meta( $post_id, $key, $value ) {
	update_post_meta( $post_id, '_wrrapd_drv_' . $key, $value );
}

function wrrapd_drivers_get_application_by_user( $user_id ) {
	$posts = get_posts(
		array(
			'post_type'      => WRRAPD_DRIVERS_CPT,
			'posts_per_page' => 1,
			'meta_key'       => '_wrrapd_drv_user_id',
			'meta_value'     => (string) $user_id,
			'post_status'    => 'publish',
		)
	);
	return $posts ? $posts[0] : null;
}

function wrrapd_drivers_get_application_by_email( $email ) {
	$email = strtolower( trim( (string) $email ) );
	if ( ! is_email( $email ) ) {
		return null;
	}
	$posts = get_posts(
		array(
			'post_type'      => WRRAPD_DRIVERS_CPT,
			'posts_per_page' => 1,
			'meta_key'       => '_wrrapd_drv_email',
			'meta_value'     => $email,
			'post_status'    => 'publish',
		)
	);
	return $posts ? $posts[0] : null;
}

function wrrapd_drivers_greeting_name( $app_id ) {
	$nick = trim( (string) wrrapd_drivers_get_meta( $app_id, 'nickname' ) );
	if ( $nick !== '' ) {
		return $nick;
	}
	$first = trim( (string) wrrapd_drivers_get_meta( $app_id, 'first_name' ) );
	if ( $first !== '' ) {
		return $first;
	}
	return 'there';
}

function wrrapd_drivers_from_email_address() {
	if ( function_exists( 'wrrapd_wrapstars_from_email_address' ) ) {
		return wrrapd_wrapstars_from_email_address();
	}
	return 'admin@wrrapd.com';
}

function wrrapd_drivers_admin_notify_email() {
	if ( defined( 'WRRAPD_DRIVERS_ADMIN_EMAIL' ) && WRRAPD_DRIVERS_ADMIN_EMAIL !== '' ) {
		return (string) WRRAPD_DRIVERS_ADMIN_EMAIL;
	}
	if ( defined( 'WRRAPD_WRAPSTARS_ADMIN_EMAIL' ) && WRRAPD_WRAPSTARS_ADMIN_EMAIL !== '' ) {
		return (string) WRRAPD_WRAPSTARS_ADMIN_EMAIL;
	}
	return 'admin@wrrapd.com';
}

function wrrapd_drivers_brand_logo_url() {
	if ( function_exists( 'wrrapd_wrapstars_brand_logo_url' ) ) {
		return wrrapd_wrapstars_brand_logo_url();
	}
	return 'https://wrrapd.com/wp-content/uploads/wrrapd-logo.png';
}

function wrrapd_drivers_send_email( $to, $subject, $body, $is_html = false, $bcc = '' ) {
	if ( function_exists( 'wrrapd_wrapstars_send_email' ) ) {
		return wrrapd_wrapstars_send_email( $to, $subject, $body, $is_html, $bcc );
	}
	$headers = array( 'From: Wrrapd <' . wrrapd_drivers_from_email_address() . '>' );
	if ( $is_html ) {
		$headers[] = 'Content-Type: text/html; charset=UTF-8';
	}
	$bcc     = sanitize_email( (string) $bcc );
	$to_norm = strtolower( sanitize_email( (string) $to ) );
	if ( $bcc !== '' && is_email( $bcc ) && strtolower( $bcc ) !== $to_norm ) {
		$headers[] = 'Bcc: ' . $bcc;
	}
	return wp_mail( $to, $subject, $body, $headers );
}

function wrrapd_drivers_generate_temp_password() {
	return 'Drive' . (string) wp_rand( 1000, 9999 ) . chr( wp_rand( 65, 90 ) ) . '!';
}

function wrrapd_drivers_invite_ttl_seconds() {
	$days = defined( 'WRRAPD_DRIVERS_INVITE_TTL_DAYS' ) ? (int) WRRAPD_DRIVERS_INVITE_TTL_DAYS : 15;
	if ( $days < 1 ) {
		$days = 15;
	}
	return $days * DAY_IN_SECONDS;
}

function wrrapd_drivers_get_invite_expires_at( $app_id ) {
	$explicit = (string) wrrapd_drivers_get_meta( $app_id, 'invite_expires_at' );
	if ( $explicit !== '' ) {
		return $explicit;
	}
	$issued = (string) wrrapd_drivers_get_meta( $app_id, 'portal_password_issued_at' );
	if ( $issued === '' ) {
		$issued = (string) wrrapd_drivers_get_meta( $app_id, 'approved_at' );
	}
	if ( $issued === '' ) {
		return '';
	}
	$ts = strtotime( $issued );
	return $ts ? gmdate( 'c', $ts + wrrapd_drivers_invite_ttl_seconds() ) : '';
}

/**
 * Format a stored ISO hire stamp for WP Admin (site timezone).
 *
 * @param string $iso UTC/ISO timestamp.
 * @return string
 */
function wrrapd_drivers_format_admin_stamp( $iso ) {
	$iso = trim( (string) $iso );
	if ( $iso === '' ) {
		return '';
	}
	$ts = strtotime( $iso );
	if ( ! $ts ) {
		return $iso;
	}
	return wp_date( 'M j, Y, g:i A T', $ts );
}

/**
 * Print hire date/time rows on a WP Admin JoyRider card.
 *
 * @param int $id Application post ID.
 */
function wrrapd_drivers_admin_echo_hire_timeline( $id ) {
	$id   = (int) $id;
	$rows = array(
		'Application submitted' => wrrapd_drivers_get_meta( $id, 'submitted_at' ),
		'Interview requested'   => wrrapd_drivers_get_meta( $id, 'interview_at' ),
		'Interview skipped'     => wrrapd_drivers_get_meta( $id, 'interview_skipped_at' ),
		'Approved'              => wrrapd_drivers_get_meta( $id, 'approved_at' ),
		'Login invite sent'     => wrrapd_drivers_get_meta( $id, 'portal_password_issued_at' ),
		'Invite expires'        => wrrapd_drivers_get_invite_expires_at( $id ),
		'Invite expired'        => wrrapd_drivers_get_meta( $id, 'invite_expired_at' ),
		'Activated'             => wrrapd_drivers_get_meta( $id, 'activated_at' ),
		'Rejected'              => wrrapd_drivers_get_meta( $id, 'rejected_at' ),
		'Offer declined'        => wrrapd_drivers_get_meta( $id, 'declined_at' ),
		'Previous decline'      => wrrapd_drivers_get_meta( $id, 'previous_declined_at' ),
		'Reinvited'             => wrrapd_drivers_get_meta( $id, 'reinvited_at' ),
		'Suspended'             => wrrapd_drivers_get_meta( $id, 'suspended_at' ),
		'Unsuspended'           => wrrapd_drivers_get_meta( $id, 'unsuspended_at' ),
		'Notes updated'         => wrrapd_drivers_get_meta( $id, 'notes_updated_at' ),
		'Reset to review'       => wrrapd_drivers_get_meta( $id, 'reset_at' ),
	);
	echo '<h3>Hire dates</h3><table class="widefat" style="max-width:560px;margin:8px 0;"><tbody>';
	$any = false;
	foreach ( $rows as $label => $iso ) {
		$fmt = wrrapd_drivers_format_admin_stamp( $iso );
		if ( $fmt === '' ) {
			continue;
		}
		$any = true;
		echo '<tr><td>' . esc_html( $label ) . '</td><td><strong>' . esc_html( $fmt ) . '</strong></td></tr>';
	}
	if ( ! $any ) {
		echo '<tr><td colspan="2">No hire timestamps yet.</td></tr>';
	}
	echo '</tbody></table>';
}

function wrrapd_drivers_invite_is_expired( $app_id ) {
	if ( (string) wrrapd_drivers_get_meta( $app_id, 'status' ) !== 'approved' ) {
		return false;
	}
	$expires = wrrapd_drivers_get_invite_expires_at( $app_id );
	if ( $expires === '' ) {
		return false;
	}
	$ts = strtotime( $expires );
	return $ts && time() > $ts;
}

function wrrapd_drivers_invalidate_expired_invite( $app_id ) {
	if ( (string) wrrapd_drivers_get_meta( $app_id, 'status' ) !== 'approved' ) {
		return;
	}
	if ( (string) wrrapd_drivers_get_meta( $app_id, 'invite_expired_at' ) === '' ) {
		wrrapd_drivers_set_meta( $app_id, 'invite_expired_at', gmdate( 'c' ) );
	}
	wrrapd_drivers_set_meta( $app_id, 'decline_token', '' );
	$user_id = (int) wrrapd_drivers_get_meta( $app_id, 'user_id' );
	if ( $user_id && get_userdata( $user_id ) ) {
		wp_set_password( wp_generate_password( 32, true, true ), $user_id );
	}
}

function wrrapd_drivers_enforce_active_invite_or_logout( $user_id ) {
	$app = wrrapd_drivers_get_application_by_user( $user_id );
	if ( ! $app || ! wrrapd_drivers_invite_is_expired( $app->ID ) ) {
		return false;
	}
	wrrapd_drivers_invalidate_expired_invite( $app->ID );
	wp_logout();
	return true;
}

function wrrapd_drivers_step_complete( $app_id, $step ) {
	return (string) wrrapd_drivers_get_meta( $app_id, 'step_' . $step ) === '1';
}

function wrrapd_drivers_mark_step_complete( $app_id, $step ) {
	wrrapd_drivers_set_meta( $app_id, 'step_' . $step, '1' );
	wrrapd_drivers_set_meta( $app_id, 'onboarding_step', wrrapd_drivers_next_onboarding_step( $step ) );
}

function wrrapd_drivers_can_access_step( $app_id, $step ) {
	$steps = array_keys( wrrapd_drivers_onboarding_steps() );
	$idx   = array_search( $step, $steps, true );
	if ( $idx === false ) {
		return false;
	}
	for ( $i = 0; $i < $idx; $i++ ) {
		if ( ! wrrapd_drivers_step_complete( $app_id, $steps[ $i ] ) ) {
			return false;
		}
	}
	return true;
}

function wrrapd_drivers_set_must_change_password( $user_id, $app_id, $must ) {
	wrrapd_drivers_set_meta( $app_id, 'must_change_password', $must ? '1' : '' );
	if ( $must ) {
		update_user_meta( $user_id, '_wrrapd_drv_must_change_password', '1' );
	} else {
		delete_user_meta( $user_id, '_wrrapd_drv_must_change_password' );
	}
}

function wrrapd_drivers_user_must_change_password( $user_id ) {
	return get_user_meta( $user_id, '_wrrapd_drv_must_change_password', true ) === '1';
}

function wrrapd_drivers_portal_redirect_for_user( $user_id ) {
	return wrrapd_drivers_pros_url( '/driver-onboarding/' );
}

function wrrapd_drivers_handle_upload( $app_id, $field, $allowed = array( 'jpg', 'jpeg', 'png', 'pdf' ) ) {
	if ( empty( $_FILES[ $field ]['name'] ) ) {
		return array( 'ok' => false, 'error' => 'Please upload the required file.' );
	}
	if ( ! function_exists( 'wp_handle_upload' ) ) {
		require_once ABSPATH . 'wp-admin/includes/file.php';
	}
	$file = $_FILES[ $field ];
	$ext  = strtolower( pathinfo( (string) $file['name'], PATHINFO_EXTENSION ) );
	if ( ! in_array( $ext, $allowed, true ) ) {
		return array( 'ok' => false, 'error' => 'Invalid file type. Allowed: ' . implode( ', ', $allowed ) );
	}
	$upload = wp_handle_upload(
		$file,
		array(
			'test_form' => false,
			'mimes'     => array(
				'jpg|jpeg|jpe' => 'image/jpeg',
				'png'          => 'image/png',
				'pdf'          => 'application/pdf',
			),
		)
	);
	if ( isset( $upload['error'] ) ) {
		return array( 'ok' => false, 'error' => (string) $upload['error'] );
	}
	return array( 'ok' => true, 'path' => (string) ( $upload['url'] ?? $upload['file'] ?? '' ) );
}

function wrrapd_drivers_block_driver_wp_admin() {
	if ( wp_doing_ajax() || ! is_user_logged_in() || current_user_can( 'manage_options' ) ) {
		return;
	}
	if ( wrrapd_drivers_is_driver_user( get_current_user_id() ) ) {
		wp_safe_redirect( wrrapd_drivers_portal_redirect_for_user( get_current_user_id() ) );
		exit;
	}
}

function wrrapd_drivers_login_redirect( $redirect_to, $requested_redirect_to, $user ) {
	if ( is_wp_error( $user ) || ! $user instanceof WP_User ) {
		return $redirect_to;
	}
	// Administrators are handled by WrapStars login_redirect → wp-admin.
	if ( user_can( $user, 'manage_options' ) ) {
		foreach ( array( $requested_redirect_to, $redirect_to ) as $url ) {
			if ( is_string( $url ) && $url !== '' && strpos( $url, '/wp-admin' ) !== false ) {
				return $url;
			}
		}
		return admin_url();
	}
	if ( wrrapd_drivers_is_onboarding_eligible_user( $user->ID ) ) {
		if ( $requested_redirect_to !== '' && strpos( $requested_redirect_to, 'driver-onboarding' ) !== false ) {
			return $requested_redirect_to;
		}
		return wrrapd_drivers_portal_redirect_for_user( $user->ID );
	}
	return $redirect_to;
}

function wrrapd_drivers_body_class( $classes ) {
	$classes[] = 'wrrapd-drivers-portal';
	return $classes;
}

function wrrapd_drivers_enqueue_assets() {
	if ( ! wrrapd_drivers_is_portal_host() ) {
		return;
	}
	$uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '';
	$need = (bool) preg_match( '#/(drive|driver-login|driver-onboarding|driver-decline|decline-driver)(/|$)#', $uri );
	if ( ! $need && ! is_singular() ) {
		// Still load on pages that may use shortcodes without path match.
		$need = true;
	}
	$ws_css = dirname( __FILE__ ) . '/wrrapd-wrapstars.css';
	if ( is_readable( $ws_css ) && ! wp_style_is( 'wrrapd-wrapstars', 'enqueued' ) ) {
		wp_enqueue_style(
			'wrrapd-wrapstars',
			content_url( 'mu-plugins/wrrapd-wrapstars.css' ),
			array(),
			defined( 'WRRAPD_WRAPSTARS_BUILD' ) ? WRRAPD_WRAPSTARS_BUILD : '1'
		);
	}
	$drv_css = dirname( __FILE__ ) . '/wrrapd-drivers.css';
	if ( is_readable( $drv_css ) ) {
		wp_enqueue_style(
			'wrrapd-drivers',
			content_url( 'mu-plugins/wrrapd-drivers.css' ),
			array( 'wrrapd-wrapstars' ),
			WRRAPD_DRIVERS_BUILD
		);
	}
	// Multi-step JoyRider apply wizard (same UX family as WrapStars apply).
	if ( preg_match( '#/drive/driver-apply(/|$)#', $uri ) || preg_match( '#/driver-apply(/|$)#', $uri ) ) {
		$js = dirname( __FILE__ ) . '/wrrapd-drivers-apply.js';
		if ( is_readable( $js ) ) {
			$ver = WRRAPD_DRIVERS_BUILD . '-' . (string) filemtime( $js );
			wp_enqueue_script( 'wrrapd-drivers-apply', content_url( 'mu-plugins/wrrapd-drivers-apply.js' ), array(), $ver, true );
		}
	}
}

function wrrapd_drivers_host_routing() {
	if ( is_admin() ) {
		return;
	}
	$uri  = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '/';
	$path = '/' . trim( strtok( $uri, '?' ), '/' );
	if ( $path === '//' || $path === '' ) {
		$path = '/';
	}

	// Common misspelling / ad short link → JoyRider landing.
	if ( preg_match( '#^/joyrider(/|$)#', $path ) ) {
		$target = preg_replace( '#^/joyrider#', '/drive', $path, 1 );
		if ( ! is_string( $target ) || $target === '' ) {
			$target = '/drive/';
		}
		wp_safe_redirect( wrrapd_drivers_apply_url( $target ), 301 );
		exit;
	}

	$is_drive_apply = (bool) preg_match( '#^/drive(/|$)#', $path )
		|| (bool) preg_match( '#^/(drive/driver-login|drive/decline-driver|driver-login|driver-decline|decline-driver)(/|$)#', $path );
	$is_drive_ob = (bool) preg_match( '#^/driver-onboarding#', $path );

	if ( wrrapd_drivers_unified_host() ) {
		if ( $is_drive_ob ) {
			if ( ! is_user_logged_in() || ! wrrapd_drivers_is_onboarding_eligible_user( get_current_user_id() ) ) {
				wp_safe_redirect( wrrapd_drivers_portal_login_url( wrrapd_drivers_apply_url( $path ) ) );
				exit;
			}
			if ( wrrapd_drivers_enforce_active_invite_or_logout( get_current_user_id() ) ) {
				wp_safe_redirect( add_query_arg( 'invite_expired', '1', wrrapd_drivers_portal_login_url( wrrapd_drivers_apply_url( $path ) ) ) );
				exit;
			}
		}
		if ( preg_match( '#^/(drive/driver-login|driver-login)(/|$)#', $path ) && is_user_logged_in() && wrrapd_drivers_is_onboarding_eligible_user( get_current_user_id() ) ) {
			if ( wrrapd_drivers_enforce_active_invite_or_logout( get_current_user_id() ) ) {
				wp_safe_redirect( add_query_arg( 'invite_expired', '1', wrrapd_drivers_portal_login_url() ) );
				exit;
			}
			wp_safe_redirect( wrrapd_drivers_portal_redirect_for_user( get_current_user_id() ) );
			exit;
		}
		return;
	}

	if ( wrrapd_drivers_is_apply_host() ) {
		if ( $is_drive_ob ) {
			wp_safe_redirect( wrrapd_drivers_pros_url( $path ) );
			exit;
		}
		if ( preg_match( '#^/(drive/driver-login|driver-login)(/|$)#', $path ) && is_user_logged_in() && wrrapd_drivers_is_onboarding_eligible_user( get_current_user_id() ) ) {
			if ( wrrapd_drivers_enforce_active_invite_or_logout( get_current_user_id() ) ) {
				wp_safe_redirect( add_query_arg( 'invite_expired', '1', wrrapd_drivers_portal_login_url() ) );
				exit;
			}
			wp_safe_redirect( wrrapd_drivers_portal_redirect_for_user( get_current_user_id() ) );
			exit;
		}
		return;
	}

	if ( wrrapd_drivers_is_pros_host() ) {
		if ( $is_drive_apply ) {
			wp_safe_redirect( wrrapd_drivers_apply_url( $path ) );
			exit;
		}
		if ( $is_drive_ob ) {
			if ( ! is_user_logged_in() || ! wrrapd_drivers_is_onboarding_eligible_user( get_current_user_id() ) ) {
				wp_safe_redirect( wrrapd_drivers_portal_login_url( wrrapd_drivers_pros_url( $path ) ) );
				exit;
			}
			if ( wrrapd_drivers_enforce_active_invite_or_logout( get_current_user_id() ) ) {
				wp_safe_redirect( add_query_arg( 'invite_expired', '1', wrrapd_drivers_portal_login_url( wrrapd_drivers_pros_url( $path ) ) ) );
				exit;
			}
		}
	}
}

function wrrapd_drivers_maybe_handle_posts() {
	if ( empty( $_POST['wrrapd_drv_action'] ) ) {
		return;
	}
	$action = sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_action'] ) );
	if ( $action === 'apply' ) {
		wrrapd_drivers_process_application();
	} elseif ( $action === 'portal_login' ) {
		wrrapd_drivers_process_portal_login();
	} elseif ( $action === 'onboarding_step' ) {
		wrrapd_drivers_process_onboarding_step();
	} elseif ( $action === 'orientation_quiz' ) {
		wrrapd_drivers_process_orientation_quiz();
	} elseif ( $action === 'change_password' ) {
		wrrapd_drivers_process_change_password();
	} elseif ( $action === 'decline_offer' ) {
		wrrapd_drivers_process_decline_offer();
	} elseif ( $action === 'save_profile' ) {
		wrrapd_drivers_process_profile_save();
	} elseif ( $action === 'profile_password' ) {
		wrrapd_drivers_process_profile_password();
	}
}

/**
 * JoyRider profile — contact & mailing edits (approved / active only).
 */
function wrrapd_drivers_process_profile_save() {
	if ( ! is_user_logged_in() || ! isset( $_POST['wrrapd_drv_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_nonce'] ) ), 'wrrapd_drv_profile' ) ) {
		return;
	}
	$user_id = get_current_user_id();
	$app     = wrrapd_drivers_get_application_by_user( $user_id );
	if ( ! $app ) {
		$GLOBALS['wrrapd_drv_profile_errors'] = array( 'No JoyRider application is linked to this account.' );
		return;
	}
	if ( ! in_array( (string) wrrapd_drivers_get_meta( $app->ID, 'status' ), array( 'approved', 'active' ), true ) ) {
		$GLOBALS['wrrapd_drv_profile_errors'] = array( 'Profile editing is available after approval.' );
		return;
	}
	$first = sanitize_text_field( wp_unslash( $_POST['first_name'] ?? '' ) );
	$last  = sanitize_text_field( wp_unslash( $_POST['last_name'] ?? '' ) );
	$email = sanitize_email( wp_unslash( $_POST['email'] ?? '' ) );
	if ( $first === '' || $last === '' || ! is_email( $email ) ) {
		$GLOBALS['wrrapd_drv_profile_errors'] = array( 'First name, last name, and a valid email are required.' );
		return;
	}
	$middle = sanitize_text_field( wp_unslash( $_POST['middle_name'] ?? '' ) );
	wrrapd_drivers_set_meta( $app->ID, 'first_name', $first );
	wrrapd_drivers_set_meta( $app->ID, 'middle_name', $middle );
	wrrapd_drivers_set_meta( $app->ID, 'last_name', $last );
	wrrapd_drivers_set_meta( $app->ID, 'full_name', trim( preg_replace( '/\s+/', ' ', $first . ' ' . $middle . ' ' . $last ) ) );
	wrrapd_drivers_set_meta( $app->ID, 'nickname', sanitize_text_field( wp_unslash( $_POST['nickname'] ?? '' ) ) );
	wrrapd_drivers_set_meta( $app->ID, 'email', strtolower( $email ) );
	$mobile = sanitize_text_field( wp_unslash( $_POST['phone_mobile'] ?? '' ) );
	wrrapd_drivers_set_meta( $app->ID, 'phone_mobile', $mobile );
	wrrapd_drivers_set_meta( $app->ID, 'phone', $mobile );
	wrrapd_drivers_set_meta( $app->ID, 'address_line1', sanitize_text_field( wp_unslash( $_POST['address_line1'] ?? '' ) ) );
	wrrapd_drivers_set_meta( $app->ID, 'address_line2', sanitize_text_field( wp_unslash( $_POST['address_line2'] ?? '' ) ) );
	wrrapd_drivers_set_meta( $app->ID, 'city', sanitize_text_field( wp_unslash( $_POST['city'] ?? '' ) ) );
	$pf_zip = sanitize_text_field( wp_unslash( $_POST['postal_code'] ?? '' ) );
	$pf_state = function_exists( 'wrrapd_drivers_normalize_application_state' )
		? wrrapd_drivers_normalize_application_state( strtoupper( sanitize_text_field( wp_unslash( $_POST['state'] ?? '' ) ) ), $pf_zip )
		: strtoupper( sanitize_text_field( wp_unslash( $_POST['state'] ?? '' ) ) );
	wrrapd_drivers_set_meta( $app->ID, 'state', $pf_state );
	wrrapd_drivers_set_meta( $app->ID, 'postal_code', $pf_zip );
	wrrapd_drivers_set_meta( $app->ID, 'vehicle_type', sanitize_text_field( wp_unslash( $_POST['vehicle_type'] ?? '' ) ) );
	wrrapd_drivers_set_meta( $app->ID, 'profile_updated_at', gmdate( 'c' ) );
	$user = get_userdata( $user_id );
	if ( $user && strtolower( (string) $user->user_email ) !== strtolower( $email ) && ! email_exists( $email ) ) {
		wp_update_user( array( 'ID' => $user_id, 'user_email' => strtolower( $email ), 'display_name' => wrrapd_drivers_get_meta( $app->ID, 'full_name' ) ) );
	}
	$GLOBALS['wrrapd_drv_profile_ok'] = true;
}

/**
 * JoyRider profile — password change at any time after approval.
 */
function wrrapd_drivers_process_profile_password() {
	if ( ! is_user_logged_in() || ! isset( $_POST['wrrapd_drv_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_nonce'] ) ), 'wrrapd_drv_profile_pw' ) ) {
		$GLOBALS['wrrapd_drv_profile_pw_error'] = 'Security check failed. Please try again.';
		return;
	}
	$user_id = get_current_user_id();
	$user    = get_userdata( $user_id );
	$current = (string) wp_unslash( $_POST['current_password'] ?? '' );
	$new     = (string) wp_unslash( $_POST['new_password'] ?? '' );
	$confirm = (string) wp_unslash( $_POST['confirm_password'] ?? '' );
	if ( ! $user || ! wp_check_password( $current, $user->user_pass, $user_id ) ) {
		$GLOBALS['wrrapd_drv_profile_pw_error'] = 'Current password is incorrect.';
		return;
	}
	if ( strlen( $new ) < 10 ) {
		$GLOBALS['wrrapd_drv_profile_pw_error'] = 'Choose a new password with at least 10 characters.';
		return;
	}
	if ( $new !== $confirm ) {
		$GLOBALS['wrrapd_drv_profile_pw_error'] = 'New password and confirmation do not match.';
		return;
	}
	if ( $new === $current ) {
		$GLOBALS['wrrapd_drv_profile_pw_error'] = 'Pick a password different from your current one.';
		return;
	}
	wp_set_password( $new, $user_id );
	$app = wrrapd_drivers_get_application_by_user( $user_id );
	if ( $app ) {
		wrrapd_drivers_set_must_change_password( $user_id, (int) $app->ID, false );
		wrrapd_drivers_set_meta( $app->ID, 'password_changed_at', gmdate( 'c' ) );
	}
	wp_set_current_user( $user_id );
	wp_set_auth_cookie( $user_id, true );
	$GLOBALS['wrrapd_drv_profile_pw_ok'] = true;
}

function wrrapd_drivers_process_portal_login() {
	if ( ! isset( $_POST['wrrapd_drv_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_nonce'] ) ), 'wrrapd_drv_login' ) ) {
		return;
	}
	$email    = sanitize_email( wp_unslash( $_POST['email'] ?? '' ) );
	$password = (string) wp_unslash( $_POST['password'] ?? '' );
	$user     = wp_authenticate( $email, $password );
	if ( is_wp_error( $user ) ) {
		$GLOBALS['wrrapd_drv_login_error'] = 'Invalid email or password.';
		return;
	}
	if ( wrrapd_drivers_onboarding_closed_for_user( $user->ID ) ) {
		wp_set_current_user( $user->ID );
		wp_set_auth_cookie( $user->ID, true );
		wp_safe_redirect( wrrapd_drivers_courier_app_url() );
		exit;
	}
	if ( wrrapd_drivers_is_onboarding_eligible_user( $user->ID ) ) {
		$app = wrrapd_drivers_get_application_by_user( $user->ID );
		if ( $app && (string) wrrapd_drivers_get_meta( $app->ID, 'status' ) === 'declined' ) {
			$GLOBALS['wrrapd_drv_login_error'] = 'This invitation was declined.';
			return;
		}
		if ( $app && wrrapd_drivers_invite_is_expired( $app->ID ) ) {
			wrrapd_drivers_invalidate_expired_invite( $app->ID );
			$GLOBALS['wrrapd_drv_login_error'] = 'Your invitation has expired. Contact us to resend.';
			return;
		}
		wp_set_current_user( $user->ID );
		wp_set_auth_cookie( $user->ID, true );
		wp_safe_redirect( wrrapd_drivers_portal_redirect_for_user( $user->ID ) );
		exit;
	}
	$GLOBALS['wrrapd_drv_login_error'] = 'This login is for approved JoyRiders only.';
	return;
}

function wrrapd_drivers_process_change_password() {
	if ( ! is_user_logged_in() || ! isset( $_POST['wrrapd_drv_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_nonce'] ) ), 'wrrapd_drv_change_pw' ) ) {
		return;
	}
	$user_id = get_current_user_id();
	$pw1     = (string) wp_unslash( $_POST['password'] ?? '' );
	$pw2     = (string) wp_unslash( $_POST['password2'] ?? '' );
	if ( strlen( $pw1 ) < 10 ) {
		$GLOBALS['wrrapd_drv_pw_error'] = 'Password must be at least 10 characters.';
		return;
	}
	if ( $pw1 !== $pw2 ) {
		$GLOBALS['wrrapd_drv_pw_error'] = 'Passwords do not match.';
		return;
	}
	wp_set_password( $pw1, $user_id );
	$app = wrrapd_drivers_get_application_by_user( $user_id );
	if ( $app ) {
		wrrapd_drivers_set_must_change_password( $user_id, $app->ID, false );
	}
	wp_set_current_user( $user_id );
	wp_set_auth_cookie( $user_id, true );
	wp_safe_redirect( wrrapd_drivers_portal_redirect_for_user( $user_id ) );
	exit;
}

function wrrapd_drivers_process_onboarding_step() {
	if ( ! is_user_logged_in() || ! isset( $_POST['wrrapd_drv_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_nonce'] ) ), 'wrrapd_drv_onboarding' ) ) {
		return;
	}
	$app = wrrapd_drivers_get_application_by_user( get_current_user_id() );
	if ( ! $app || (string) wrrapd_drivers_get_meta( $app->ID, 'status' ) !== 'approved' ) {
		return;
	}
	$step = sanitize_text_field( wp_unslash( $_POST['step'] ?? '' ) );
	if ( ! wrrapd_drivers_can_access_step( $app->ID, $step ) ) {
		return;
	}
	$placeholders = array( 'policies', 'background', 'identity', 'tax_1099', 'bank_payout' );
	if ( $step === 'welcome' ) {
		wrrapd_drivers_mark_step_complete( $app->ID, 'welcome' );
		wp_safe_redirect( wrrapd_drivers_onboarding_step_url( 'agreement' ) );
		exit;
	}
	if ( $step === 'agreement' ) {
		if ( wrrapd_drivers_step_complete( $app->ID, 'agreement' ) || (string) wrrapd_drivers_get_meta( $app->ID, 'esign_accepted_at' ) !== '' ) {
			$GLOBALS['wrrapd_drv_ob_error'] = 'These agreements are already accepted.';
			return;
		}
		if ( ! function_exists( 'wrrapd_esign_validate_acceptance' ) ) {
			$GLOBALS['wrrapd_drv_ob_error'] = 'Agreement module missing. Contact support.';
			return;
		}
		$esign = wrrapd_esign_validate_acceptance( 'joyrider' );
		if ( empty( $esign['ok'] ) ) {
			$GLOBALS['wrrapd_drv_ob_error'] = $esign['error'] ?? 'Please accept the agreements to continue.';
			return;
		}
		wrrapd_esign_store_meta(
			static function ( $k, $v ) use ( $app ) {
				wrrapd_drivers_set_meta( $app->ID, $k, $v );
			},
			$esign['meta']
		);
		wrrapd_drivers_set_meta( $app->ID, 'ic_signed_at', $esign['meta']['esign_accepted_at'] );
		wrrapd_drivers_mark_step_complete( $app->ID, 'agreement' );
		wp_safe_redirect( wrrapd_drivers_onboarding_step_url( wrrapd_drivers_next_onboarding_step( 'agreement' ) ) );
		exit;
	}
	if ( in_array( $step, $placeholders, true ) ) {
		if ( empty( $_POST['placeholder_ack'] ) && empty( $_POST['step_ack'] ) ) {
			$GLOBALS['wrrapd_drv_ob_error'] = 'Please acknowledge to continue.';
			return;
		}
		wrrapd_drivers_mark_step_complete( $app->ID, $step );
		wp_safe_redirect( wrrapd_drivers_onboarding_step_url( wrrapd_drivers_next_onboarding_step( $step ) ) );
		exit;
	}
	if ( $step === 'insurance' ) {
		$upload = wrrapd_drivers_handle_upload( $app->ID, 'insurance_file' );
		if ( ! $upload['ok'] ) {
			$GLOBALS['wrrapd_drv_ob_error'] = $upload['error'];
			return;
		}
		wrrapd_drivers_set_meta( $app->ID, 'insurance_file', $upload['path'] );
		wrrapd_drivers_mark_step_complete( $app->ID, 'insurance' );
		wp_safe_redirect( wrrapd_drivers_onboarding_step_url( 'identity' ) );
		exit;
	}
	if ( $step === 'w9' ) {
		if ( ! function_exists( 'wrrapd_w9_submit_for_app' ) ) {
			$GLOBALS['wrrapd_drv_ob_error'] = 'W-9 module missing. Contact support.';
			return;
		}
		$w9 = wrrapd_w9_submit_for_app( 'joyrider', $app->ID );
		if ( empty( $w9['ok'] ) ) {
			$GLOBALS['wrrapd_drv_ob_error'] = $w9['error'] ?? 'We could not save your W-9.';
			return;
		}
		wrrapd_drivers_mark_step_complete( $app->ID, 'w9' );
		wp_safe_redirect( wrrapd_drivers_onboarding_step_url( wrrapd_drivers_next_onboarding_step( 'w9' ) ) );
		exit;
	}
}

function wrrapd_drivers_process_orientation_quiz() {
	if ( ! is_user_logged_in() || ! isset( $_POST['wrrapd_drv_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_nonce'] ) ), 'wrrapd_drv_onboarding' ) ) {
		return;
	}
	$app = wrrapd_drivers_get_application_by_user( get_current_user_id() );
	if ( ! $app ) {
		return;
	}
	$score = 0;
	if ( ( $_POST['q1'] ?? '' ) === 'scan' ) {
		$score++;
	}
	if ( ( $_POST['q2'] ?? '' ) === 'proof' ) {
		$score++;
	}
	if ( ( $_POST['q3'] ?? '' ) === 'wrapstar' ) {
		$score++;
	}
	wrrapd_drivers_set_meta( $app->ID, 'orientation_score', (string) $score );
	if ( $score < 3 ) {
		$GLOBALS['wrrapd_drv_ob_error'] = 'Please review the answers and try again (need 3/3).';
		return;
	}
	wrrapd_drivers_mark_step_complete( $app->ID, 'orientation' );
	wp_safe_redirect( wrrapd_drivers_onboarding_step_url( 'background' ) );
	exit;
}

function wrrapd_drivers_process_decline_offer() {
	if ( ! isset( $_POST['wrrapd_drv_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_nonce'] ) ), 'wrrapd_drv_decline' ) ) {
		return;
	}
	$app_id = (int) ( $_POST['app'] ?? 0 );
	$token  = sanitize_text_field( wp_unslash( $_POST['token'] ?? '' ) );
	$note   = sanitize_textarea_field( wp_unslash( $_POST['decline_note'] ?? '' ) );
	$result = wrrapd_drivers_mark_offer_declined( $app_id, $note, $token );
	$GLOBALS['wrrapd_drv_decline_result'] = $result;
}

function wrrapd_drivers_provision_approved_user( $app_id ) {
	$email = strtolower( (string) wrrapd_drivers_get_meta( $app_id, 'email' ) );
	$name  = (string) wrrapd_drivers_get_meta( $app_id, 'full_name' );
	if ( ! is_email( $email ) ) {
		return new WP_Error( 'invalid_email', 'Application email missing.' );
	}
	$password = wrrapd_drivers_generate_temp_password();
	$user_id  = (int) wrrapd_drivers_get_meta( $app_id, 'user_id' );
	if ( $user_id && get_userdata( $user_id ) ) {
		wp_set_password( $password, $user_id );
	} elseif ( email_exists( $email ) ) {
		$user_id = (int) email_exists( $email );
		wp_set_password( $password, $user_id );
	} else {
		$user_id = wp_create_user( $email, $password, $email );
		if ( is_wp_error( $user_id ) ) {
			return $user_id;
		}
	}
	$first = (string) wrrapd_drivers_get_meta( $app_id, 'first_name' );
	if ( $first === '' ) {
		$first = (string) strtok( $name, ' ' );
	}
	wp_update_user(
		array(
			'ID'           => $user_id,
			'display_name' => $name,
			'first_name'   => $first,
		)
	);
	wrrapd_drivers_set_meta( $app_id, 'user_id', $user_id );
	wrrapd_drivers_set_user_role( $user_id, 'driver_approved' );
	wrrapd_drivers_set_meta( $app_id, 'portal_password_issued_at', gmdate( 'c' ) );
	wrrapd_drivers_set_meta( $app_id, 'invite_expires_at', gmdate( 'c', time() + wrrapd_drivers_invite_ttl_seconds() ) );
	wrrapd_drivers_set_meta( $app_id, 'invite_expired_at', '' );
	wrrapd_drivers_set_must_change_password( $user_id, $app_id, true );
	wrrapd_drivers_set_meta( $app_id, 'declined_at', '' );
	$decline_token = wp_generate_password( 40, false, false );
	wrrapd_drivers_set_meta( $app_id, 'decline_token', $decline_token );
	return array(
		'user_id'       => $user_id,
		'password'      => $password,
		'decline_token' => $decline_token,
	);
}

function wrrapd_drivers_decline_offer_url( $app_id, $token ) {
	return add_query_arg(
		array(
			'app'   => (int) $app_id,
			'token' => rawurlencode( (string) $token ),
		),
		wrrapd_drivers_apply_url( '/drive/decline-driver/' )
	);
}

function wrrapd_drivers_send_approval_credentials_email( $app_id, $password, $context = 'approve' ) {
	$email   = wrrapd_drivers_get_meta( $app_id, 'email' );
	$greet   = wrrapd_drivers_greeting_name( $app_id );
	$login   = wrrapd_drivers_portal_login_url( wrrapd_drivers_pros_url( '/driver-onboarding/' ), $greet );
	$token   = (string) wrrapd_drivers_get_meta( $app_id, 'decline_token' );
	$decline = $token !== '' ? wrrapd_drivers_decline_offer_url( $app_id, $token ) : wrrapd_drivers_apply_url( '/drive/decline-driver/' );
	$subject = 'Congratulations — welcome to the Wrrapd JoyRider network';
	$lead    = 'We are thrilled to welcome you as a Wrrapd JoyRider.';
	if ( $context === 'reinvite' ) {
		$subject = 'Welcome back — your Wrrapd JoyRider invitation is open';
		$lead    = 'We are delighted to reopen your JoyRider invitation.';
	} elseif ( $context === 'resend' ) {
		$subject = 'Your Wrrapd JoyRider login details';
		$lead    = 'Here are fresh portal credentials. Earlier temporary passwords no longer work.';
	}
	$body  = "Hi {$greet},\n\n{$lead}\n\n";
	$body .= "Please log in to begin onboarding. You will choose a new password first.\n\n";
	$body .= "Login: {$login}\nUsername: {$email}\nTemporary password: {$password}\n\n";
	$body .= "This link and password expire in 15 days.\n\n";
	$body .= "Decline this offer (no login): {$decline}\n\n";
	$body .= "— Team Wrrapd\n";
	wrrapd_drivers_send_email( $email, $subject, $body );
}

function wrrapd_drivers_mark_offer_declined( $app_id, $note = '', $token = null ) {
	$app_id = (int) $app_id;
	$app    = get_post( $app_id );
	if ( ! $app || $app->post_type !== WRRAPD_DRIVERS_CPT ) {
		return array( 'ok' => false, 'error' => 'Application not found.' );
	}
	$status = (string) wrrapd_drivers_get_meta( $app_id, 'status' );
	if ( ! in_array( $status, array( 'approved', 'under_review', 'interview' ), true ) ) {
		return array( 'ok' => false, 'error' => 'Offer cannot be declined from status “' . $status . '”.' );
	}
	if ( $token !== null ) {
		$expected = (string) wrrapd_drivers_get_meta( $app_id, 'decline_token' );
		if ( $expected === '' || ! hash_equals( $expected, (string) $token ) ) {
			return array( 'ok' => false, 'error' => 'Invalid or expired decline link.' );
		}
	}
	wrrapd_drivers_set_meta( $app_id, 'status', 'declined' );
	wrrapd_drivers_set_meta( $app_id, 'declined_at', gmdate( 'c' ) );
	wrrapd_drivers_set_meta( $app_id, 'decline_note', $note );
	wrrapd_drivers_set_meta( $app_id, 'decline_token', '' );
	$user_id = (int) wrrapd_drivers_get_meta( $app_id, 'user_id' );
	if ( $user_id && get_userdata( $user_id ) ) {
		wrrapd_drivers_set_user_role( $user_id, 'driver_declined' );
		wp_set_password( wp_generate_password( 32, true, true ), $user_id );
	}
	return array( 'ok' => true, 'status' => 'declined' );
}

function wrrapd_drivers_reinvite_declined_offer( $app_id, $admin_note = '' ) {
	$app_id = (int) $app_id;
	$app    = get_post( $app_id );
	if ( ! $app || $app->post_type !== WRRAPD_DRIVERS_CPT ) {
		return array( 'ok' => false, 'error' => 'Application not found.' );
	}
	if ( (string) wrrapd_drivers_get_meta( $app_id, 'status' ) !== 'declined' ) {
		return array( 'ok' => false, 'error' => 'Only declined offers can be re-invited.' );
	}
	wrrapd_drivers_set_meta( $app_id, 'previous_declined_at', wrrapd_drivers_get_meta( $app_id, 'declined_at' ) );
	wrrapd_drivers_set_meta( $app_id, 'status', 'approved' );
	wrrapd_drivers_set_meta( $app_id, 'approved_at', gmdate( 'c' ) );
	wrrapd_drivers_set_meta( $app_id, 'onboarding_step', 'welcome' );
	wrrapd_drivers_set_meta( $app_id, 'reinvited_at', gmdate( 'c' ) );
	$count = (int) wrrapd_drivers_get_meta( $app_id, 'reinvite_count', '0' );
	wrrapd_drivers_set_meta( $app_id, 'reinvite_count', (string) ( $count + 1 ) );
	if ( $admin_note !== '' ) {
		wrrapd_drivers_set_meta( $app_id, 'admin_notes', $admin_note );
	}
	$provision = wrrapd_drivers_provision_approved_user( $app_id );
	if ( is_wp_error( $provision ) ) {
		return array( 'ok' => false, 'error' => $provision->get_error_message() );
	}
	wrrapd_drivers_send_approval_credentials_email( $app_id, $provision['password'], 'reinvite' );
	return array( 'ok' => true, 'password' => $provision['password'] );
}

function wrrapd_drivers_resend_approval_invite( $app_id ) {
	$app_id = (int) $app_id;
	if ( (string) wrrapd_drivers_get_meta( $app_id, 'status' ) !== 'approved' ) {
		return array( 'ok' => false, 'error' => 'Resend requires approved status.' );
	}
	$provision = wrrapd_drivers_provision_approved_user( $app_id );
	if ( is_wp_error( $provision ) ) {
		return array( 'ok' => false, 'error' => $provision->get_error_message() );
	}
	wrrapd_drivers_send_approval_credentials_email( $app_id, $provision['password'], 'resend' );
	return array( 'ok' => true );
}

function wrrapd_drivers_reset_application_to_under_review( $app_id ) {
	$app_id = (int) $app_id;
	$app    = get_post( $app_id );
	if ( ! $app || $app->post_type !== WRRAPD_DRIVERS_CPT ) {
		return array( 'ok' => false, 'error' => 'Application not found.' );
	}
	$status = (string) wrrapd_drivers_get_meta( $app_id, 'status' );
	if ( ! in_array( $status, array( 'approved', 'declined', 'interview', 'rejected', 'abandoned' ), true ) ) {
		return array( 'ok' => false, 'error' => 'Reset is only available from approved, declined, interview, rejected, or abandoned.' );
	}
	wrrapd_drivers_set_meta( $app_id, 'status', 'under_review' );
	foreach ( array( 'approved_at', 'activated_at', 'interview_at', 'interview_skipped', 'interview_skipped_at', 'declined_at', 'decline_token', 'rejected_at', 'abandoned_at', 'must_change_password', 'invite_expires_at', 'invite_expired_at', 'portal_password_issued_at' ) as $k ) {
		wrrapd_drivers_set_meta( $app_id, $k, '' );
	}
	wrrapd_drivers_set_meta( $app_id, 'onboarding_step', 'welcome' );
	wrrapd_drivers_set_meta( $app_id, 'suspended', '0' );
	wrrapd_drivers_set_meta( $app_id, 'reset_at', gmdate( 'c' ) );
	foreach ( array_keys( wrrapd_drivers_onboarding_steps() ) as $step ) {
		wrrapd_drivers_set_meta( $app_id, 'step_' . $step, '' );
	}
	$user_id = (int) wrrapd_drivers_get_meta( $app_id, 'user_id' );
	if ( $user_id && get_userdata( $user_id ) ) {
		wrrapd_drivers_set_user_role( $user_id, 'driver_applicant' );
		delete_user_meta( $user_id, '_wrrapd_drv_must_change_password' );
		wp_set_password( wp_generate_password( 32, true, true ), $user_id );
	}
	return array( 'ok' => true );
}


function wrrapd_drivers_detect_onboarding_step_from_uri() {
	$uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '';
	$map = array(
		'/driver-onboarding/driver-agreement'   => 'agreement',
		'/driver-onboarding/driver-policies'    => 'policies',
		'/driver-onboarding/driver-orientation' => 'orientation',
		'/driver-onboarding/driver-background'  => 'background',
		'/driver-onboarding/driver-insurance'   => 'insurance',
		'/driver-onboarding/35-driver-insurance' => 'insurance',
		'/driver-onboarding/driver-identity'    => 'identity',
		'/driver-onboarding/driver-w-9'         => 'w9',
		'/driver-onboarding/driver-tax-1099'    => 'tax_1099',
		'/driver-onboarding/driver-bank-payout' => 'bank_payout',
		'/driver-onboarding/driver-activation'  => 'activation',
		'/driver-onboarding'             => 'welcome',
	);
	foreach ( $map as $needle => $step ) {
		if ( strpos( $uri, $needle ) !== false ) {
			return $step;
		}
	}
	return 'welcome';
}

function wrrapd_drivers_render_change_password_gate() {
	$err = $GLOBALS['wrrapd_drv_pw_error'] ?? '';
	ob_start();
	?>
	<div class="wrrapd-wrapstars wrrapd-drivers">
		<div class="wrrapd-wrapstars-card">
			<h1>Choose your password</h1>
			<p>For your security, set a new password before continuing JoyRider onboarding.</p>
			<?php if ( $err ) : ?>
				<div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $err ); ?></div>
			<?php endif; ?>
			<form method="post" class="wrrapd-wrapstars-form">
				<?php wp_nonce_field( 'wrrapd_drv_change_pw', 'wrrapd_drv_nonce' ); ?>
				<input type="hidden" name="wrrapd_drv_action" value="change_password" />
				<label>New password (min 10 characters)
					<input type="password" name="password" required minlength="10" autocomplete="new-password" />
				</label>
				<label>Confirm password
					<input type="password" name="password2" required minlength="10" autocomplete="new-password" />
				</label>
				<button type="submit" class="wrrapd-wrapstars-btn">Save and continue</button>
			</form>
		</div>
	</div>
	<?php
	return ob_get_clean();
}

function wrrapd_drivers_placeholder_step_config( $step ) {
	$all = array(
		'agreement'   => array(
			'title' => 'JoyRider independent contractor agreement',
			'lead'  => 'You are an independent contractor. You pick up inbound items from a nearby Wrrapd location, drop them to WrapStars, pick up flowers and finished wraps, scan each gift barcode for the delivery address (and whether flowers go with it), and make the final delivery. Pay and other commercial terms are in the Compensation Schedule you will see in the JoyRider app after activation — not on this page.',
			'needs' => array( 'JoyRider IC agreement', 'BoldSign template when WRRAPD_BOLDSIGN_DRIVER_IC_TEMPLATE_ID is set' ),
			'vendor'=> 'BoldSign send-from-template when WRRAPD_BOLDSIGN_DRIVER_IC_TEMPLATE_ID is set.',
			'ack'   => 'I have read these JoyRider duties and agree I am an independent contractor. I will e-sign the full agreement when it is presented.',
		),
		'policies'    => array(
			'title' => 'Policies & safety',
			'lead'  => 'Acknowledge JoyRider safety, package handling, and proof-of-delivery standards.',
			'needs' => array( 'JoyRider handbook PDF', 'Safety / vehicle standards PDF' ),
			'vendor'=> 'In-app PDF + checkbox.',
			'ack'   => 'I will follow Wrrapd JoyRider safety and delivery standards when final policies are published.',
		),
		'background'  => array(
			'title' => 'Background check',
			'lead'  => 'Authorized at apply. Vendor screening (e.g. Checkr) will launch here.',
			'needs' => array( 'Screening vendor invite' ),
			'vendor'=> 'Checkr or similar + webhook.',
			'ack'   => 'I authorize a background check when the vendor integration is enabled.',
		),
		'identity'    => array(
			'title' => 'Identity & license',
			'lead'  => 'Confirm government ID and valid driver license on file.',
			'needs' => array( 'License re-verify', 'Optional liveness check' ),
			'vendor'=> 'Persona / similar.',
			'ack'   => 'I confirm my ID and driver license submitted at application are accurate and valid.',
		),
		'w9'          => array(
			'title' => 'W-9 tax form',
			'lead'  => 'E-sign W-9 via BoldSign (shared WrapStar W-9 template or JoyRider-specific when provided).',
			'needs' => array( 'BoldSign W-9 template' ),
			'vendor'=> 'BoldSign W-9.',
			'ack'   => 'I will complete the W-9 when e-sign is enabled and confirm my tax details are accurate.',
		),
		'tax_1099'    => array(
			'title' => '1099 & tax acknowledgments',
			'lead'  => 'Acknowledge independent-contractor tax treatment for JoyRider earnings.',
			'needs' => array( '1099 acknowledgment PDF' ),
			'vendor'=> 'Checkbox attestation.',
			'ack'   => 'I understand I am an independent contractor and Wrrapd may issue a Form 1099 when required.',
		),
		'bank_payout' => array(
			'title' => 'Connect bank / payouts',
			'lead'  => 'Connect the account for JoyRider payouts (Stripe Connect later).',
			'needs' => array( 'Stripe Connect' ),
			'vendor'=> 'Stripe Connect Express.',
			'ack'   => 'I have a US bank account ready for JoyRider payouts and will connect it when enabled.',
		),
	);
	return $all[ $step ] ?? null;
}

function wrrapd_drivers_render_step_placeholder( $app_id, $step ) {
	$cfg = wrrapd_drivers_placeholder_step_config( $step );
	if ( ! $cfg ) {
		echo '<div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err">Unknown step.</div>';
		return;
	}
	$err = $GLOBALS['wrrapd_drv_ob_error'] ?? '';
	?>
	<div class="wrrapd-wrapstars-card">
		<p class="wrrapd-wrapstars-pill wrrapd-wrapstars-pill--placeholder">Placeholder — final documents / vendor coming soon</p>
		<h2><?php echo esc_html( $cfg['title'] ); ?></h2>
		<p class="wrrapd-wrapstars-ob-lead"><?php echo esc_html( $cfg['lead'] ); ?></p>
		<?php if ( $err ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $err ); ?></div><?php endif; ?>
		<ul class="wrrapd-wrapstars-ob-needs">
			<?php foreach ( $cfg['needs'] as $need ) : ?>
				<li><?php echo esc_html( $need ); ?></li>
			<?php endforeach; ?>
		</ul>
		<p class="wrrapd-wrapstars-ob-note"><?php echo esc_html( $cfg['vendor'] ); ?></p>
		<form method="post" class="wrrapd-wrapstars-ob-actions wrrapd-wrapstars-form">
			<?php wp_nonce_field( 'wrrapd_drv_onboarding', 'wrrapd_drv_nonce' ); ?>
			<input type="hidden" name="wrrapd_drv_action" value="onboarding_step" />
			<input type="hidden" name="step" value="<?php echo esc_attr( $step ); ?>" />
			<label class="ws-check">
				<input type="checkbox" name="placeholder_ack" value="1" required />
				<span><?php echo esc_html( $cfg['ack'] ); ?></span>
			</label>
			<button type="submit" class="wrrapd-wrapstars-btn">Continue</button>
		</form>
	</div>
	<?php
}

function wrrapd_drivers_render_step_welcome( $app_id ) {
	$greet = wrrapd_drivers_greeting_name( $app_id );
	?>
	<div class="wrrapd-wrapstars-card wrrapd-wrapstars-card--hero">
		<p class="wrrapd-wrapstars-welcome__hello">Dear <?php echo esc_html( $greet === 'there' ? 'there' : $greet ); ?>,</p>
		<p class="wrrapd-wrapstars-ob-lead">Congratulations on being invited to continue. You are an <strong>applicant</strong> completing onboarding for the logistics / delivery contractor track. You are not engaged as a JoyRider until Wrrapd activates you. This flow covers agreements, screening, insurance, tax, and payout setup.</p>
		<p class="wrrapd-wrapstars-ob-lead">Complete each step promptly so ops can activate your account. After activation you will open the JoyRider app and start scheduling deliveries.</p>
		<form method="post" class="wrrapd-wrapstars-ob-actions">
			<?php wp_nonce_field( 'wrrapd_drv_onboarding', 'wrrapd_drv_nonce' ); ?>
			<input type="hidden" name="wrrapd_drv_action" value="onboarding_step" />
			<input type="hidden" name="step" value="welcome" />
			<button type="submit" class="wrrapd-wrapstars-btn wrrapd-wrapstars-btn--lg">Continue</button>
		</form>
	</div>
	<?php
}

function wrrapd_drivers_render_step_orientation( $app_id ) {
	$err = $GLOBALS['wrrapd_drv_ob_error'] ?? '';
	?>
	<div class="wrrapd-wrapstars-card">
		<h2>Orientation quiz</h2>
		<p class="wrrapd-wrapstars-ob-lead">Answer all three correctly to continue.</p>
		<?php if ( $err ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $err ); ?></div><?php endif; ?>
		<form method="post" class="wrrapd-wrapstars-form">
			<?php wp_nonce_field( 'wrrapd_drv_onboarding', 'wrrapd_drv_nonce' ); ?>
			<input type="hidden" name="wrrapd_drv_action" value="orientation_quiz" />
			<label>How do you load delivery details for a wrapped gift?
				<select name="q1" required>
					<option value="">Select…</option>
					<option value="scan">Scan the box QR in the JoyRider app</option>
					<option value="call">Call the customer for the address</option>
					<option value="guess">Guess from the order number</option>
				</select>
			</label>
			<label>What must you capture at delivery?
				<select name="q2" required>
					<option value="">Select…</option>
					<option value="proof">Proof of delivery as instructed in the app</option>
					<option value="none">Nothing — just leave the package</option>
					<option value="video_wrap">Re-wrap the gift on camera</option>
				</select>
			</label>
			<label>Who wraps the gift before your pickup?
				<select name="q3" required>
					<option value="">Select…</option>
					<option value="wrapstar">A WrapStar (separate from JoyRiders)</option>
					<option value="me">I wrap it myself as the JoyRider</option>
					<option value="customer">The customer wraps it</option>
				</select>
			</label>
			<button type="submit" class="wrrapd-wrapstars-btn">Submit quiz</button>
		</form>
	</div>
	<?php
}

function wrrapd_drivers_render_step_insurance( $app_id ) {
	$err = $GLOBALS['wrrapd_drv_ob_error'] ?? '';
	?>
	<div class="wrrapd-wrapstars-card">
		<h2>Vehicle insurance</h2>
		<p class="wrrapd-wrapstars-ob-lead">Upload a certificate of insurance (or declaration page) for the vehicle you will use for deliveries.</p>
		<?php if ( $err ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $err ); ?></div><?php endif; ?>
		<form method="post" enctype="multipart/form-data" class="wrrapd-wrapstars-form">
			<?php wp_nonce_field( 'wrrapd_drv_onboarding', 'wrrapd_drv_nonce' ); ?>
			<input type="hidden" name="wrrapd_drv_action" value="onboarding_step" />
			<input type="hidden" name="step" value="insurance" />
			<label>Insurance file (PDF or image)
				<input type="file" name="insurance_file" accept=".pdf,.jpg,.jpeg,.png" required />
			</label>
			<button type="submit" class="wrrapd-wrapstars-btn">Upload and continue</button>
		</form>
	</div>
	<?php
}

function wrrapd_drivers_render_step_activation( $app_id ) {
	$app_url = wrrapd_drivers_courier_app_url();
	?>
	<div class="wrrapd-wrapstars-card">
		<h2>Final review &amp; JoyRider app</h2>
		<p class="wrrapd-wrapstars-ob-lead">You have completed onboarding. Our team now reviews your documents and activates your account. After activation, sign in to the JoyRider app with the same email and password you use here.</p>
		<div class="wrrapd-drivers-app-cta">
			<p><strong>JoyRider app</strong></p>
			<p><a class="wrrapd-wrapstars-btn" href="<?php echo esc_url( $app_url ); ?>" target="_blank" rel="noopener">Open the JoyRider app</a></p>
			<p class="wrrapd-wrapstars-ob-note">App Store / Play Store links will appear here when the native apps are published. Until then use the web app above.</p>
		</div>
		<p class="wrrapd-wrapstars-ob-note">No further action is needed here — watch email from <?php echo esc_html( wrrapd_drivers_from_email_address() ); ?> for activation confirmation.</p>
	</div>
	<?php
}

/**
 * Full-bleed hero video for the JoyRider landing (same pattern as WrapStars Applications_Wrrapd.mp4).
 * Looks up Media Library attachment titled/filename containing "wrrapd-driver-ad".
 *
 * @return string Escaped URL or empty string.
 */
function wrrapd_drivers_hero_video_url() {
	if ( defined( 'WRRAPD_DRIVERS_HERO_VIDEO' ) && WRRAPD_DRIVERS_HERO_VIDEO !== '' ) {
		return esc_url( WRRAPD_DRIVERS_HERO_VIDEO );
	}
	static $cached = null;
	if ( $cached !== null ) {
		return $cached;
	}
	$cached      = '';
	$attachments = get_posts(
		array(
			'post_type'      => 'attachment',
			'post_mime_type' => 'video',
			'posts_per_page' => 30,
			'post_status'    => 'inherit',
			'orderby'        => 'date',
			'order'          => 'DESC',
		)
	);
	foreach ( $attachments as $att ) {
		$title = strtolower( (string) $att->post_title );
		$file  = strtolower( (string) get_attached_file( $att->ID ) );
		$slug  = strtolower( (string) $att->post_name );
		if (
			strpos( $title, 'wrrapd-driver-ad' ) !== false
			|| strpos( $title, 'wrrapd_driver_ad' ) !== false
			|| strpos( $file, 'wrrapd-driver-ad' ) !== false
			|| strpos( $file, 'wrrapd_driver_ad' ) !== false
			|| strpos( $slug, 'wrrapd-driver-ad' ) !== false
		) {
			$cached = esc_url( wp_get_attachment_url( $att->ID ) );
			break;
		}
	}
	return $cached;
}

function wrrapd_drivers_shortcode_landing() {
	$video = wrrapd_drivers_hero_video_url();
	$apply = wrrapd_drivers_apply_url( '/drive/driver-apply/' );
	ob_start();
	?>
	<div class="wrrapd-wrapstars wrrapd-wrapstars-dasher wrrapd-drivers wrrapd-drivers-flex">
		<section class="wrrapd-wrapstars-cinema-hero">
			<div class="wrrapd-wrapstars-cinema-hero__media" aria-hidden="true">
				<?php if ( $video !== '' ) : ?>
					<video class="wrrapd-wrapstars-cinema-hero__video" src="<?php echo esc_url( $video ); ?>" autoplay muted loop playsinline preload="metadata"></video>
				<?php else : ?>
					<div class="wrrapd-wrapstars-cinema-hero__fallback"></div>
				<?php endif; ?>
			</div>
			<div class="wrrapd-wrapstars-cinema-hero__scrim" aria-hidden="true"></div>
			<div class="wrrapd-wrapstars-cinema-hero__content">
				<p class="wrrapd-wrapstars-cinema-hero__kicker">Launching city by city — apply from anywhere</p>
				<h1>Become a JoyRider</h1>
				<p class="wrrapd-wrapstars-cinema-hero__tagline">Deliver joy on your schedule.</p>
				<p class="wrrapd-wrapstars-cinema-hero__sub">Carry finished gifts to the door on a planned route, when it works for you. You keep 100% of the tips given to you when you deliver.</p>
				<a class="wrrapd-wrapstars-btn wrrapd-wrapstars-btn--xl wrrapd-wrapstars-btn--hero" href="<?php echo esc_url( $apply ); ?>">Start your application</a>
			</div>
		</section>

		<div class="wrrapd-wrapstars-dasher-body">
			<section class="wrrapd-wrapstars-dasher-band">
				<div class="wrrapd-wrapstars-dasher-band__item wrrapd-wrapstars-dasher-box">
					<h2>Your schedule</h2>
					<p>See delivery offers when you are ready. Accept the ones that fit — no shifts, no floor managers.</p>
				</div>
				<div class="wrrapd-wrapstars-dasher-band__item wrrapd-wrapstars-dasher-box">
					<h2>Earn for the route</h2>
					<p>You earn for each planned delivery route you accept. You keep 100% of tips given to you when you deliver — tips are yours, on top of your route pay.</p>
				</div>
				<div class="wrrapd-wrapstars-dasher-band__item wrrapd-wrapstars-dasher-box">
					<h2>Finished gifts, happy doors</h2>
					<p>You carry beautifully wrapped gifts to the recipient and brighten someone&rsquo;s day at the door.</p>
				</div>
			</section>

			<section class="wrrapd-wrapstars-reqs-dd">
				<h2 class="wrrapd-wrapstars-section-title">Requirements</h2>
				<div class="wrrapd-wrapstars-reqs-dd__grid">
					<div class="wrrapd-wrapstars-reqs-dd__item">
						<span class="wrrapd-wrapstars-reqs-dd__num" aria-hidden="true">1</span>
						<h3>Age &amp; license</h3>
						<p>JoyRiders must be <strong>21 or older</strong> and hold a valid U.S. driver license.</p>
					</div>
					<div class="wrrapd-wrapstars-reqs-dd__item">
						<span class="wrrapd-wrapstars-reqs-dd__num" aria-hidden="true">2</span>
						<h3>Vehicle &amp; insurance</h3>
						<p>An eligible personal vehicle in good working order, plus current auto insurance that meets your state requirements.</p>
					</div>
					<div class="wrrapd-wrapstars-reqs-dd__item">
						<span class="wrrapd-wrapstars-reqs-dd__num" aria-hidden="true">3</span>
						<h3>Driving record</h3>
						<p>A clean driving record. We review motor-vehicle history as part of the application process.</p>
					</div>
					<div class="wrrapd-wrapstars-reqs-dd__item">
						<span class="wrrapd-wrapstars-reqs-dd__num" aria-hidden="true">4</span>
						<h3>Smartphone</h3>
						<p>A modern smartphone with reliable data service for receiving offers, navigation, and proof of delivery.</p>
					</div>
					<div class="wrrapd-wrapstars-reqs-dd__item">
						<span class="wrrapd-wrapstars-reqs-dd__num" aria-hidden="true">5</span>
						<h3>Background check</h3>
						<p>Identity verification and a background check are required before you can accept live delivery offers.</p>
					</div>
				</div>
			</section>

			<section class="wrrapd-wrapstars-faq-dd">
				<h2 class="wrrapd-wrapstars-section-title">Frequently asked questions</h2>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>What does a JoyRider do?</summary>
					<p>JoyRiders pick up finished, wrapped gifts and deliver them to the recipient. You focus on a careful doorstep delivery on a schedule that works for you, and you keep 100% of tips given to you when you deliver.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>How long does the application process take?</summary>
					<p>The online application usually takes about five minutes to complete. Our team typically reviews submissions within seven days and may invite you to a short conversation before a final decision.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>What are the driving and vehicle prerequisites?</summary>
					<p>You must be at least 21 years old, hold a valid driver license, drive an eligible personal vehicle with current insurance, and maintain a clean driving record. A smartphone is required for offers and navigation.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>How are JoyRiders paid?</summary>
					<p>You are an independent contractor paid for each planned delivery route you accept. You keep 100% of tips given to you when you deliver. Tips are yours, on top of your route pay. Your rate is confirmed when you are approved.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>Are there incentives or milestone bonuses?</summary>
					<p>Yes. Discretionary incentives may be offered for peak gifting seasons and for milestones you reach on the road. Details are shared when you are approved and may change as programs evolve.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>When and how do I receive payouts?</summary>
					<p>Approved earnings are paid on a regular schedule to the bank account you provide during onboarding. You can review activity and payout status in the JoyRider app after you are activated.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>Do I keep my tips?</summary>
					<p>Yes. You keep 100% of tips given to you when you deliver, whether in cash, by card, or in the app. Tips are yours, on top of your route pay.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>Do JoyRiders wrap the gifts?</summary>
					<p>Gift wrapping is handled by WrapStars. As a JoyRider, you pick up completed orders and deliver them to the door.</p>
				</details>
				<details class="wrrapd-wrapstars-faq-dd__item">
					<summary>May I apply for a wrapping role instead?</summary>
					<p>Yes. If you prefer to wrap gifts without delivering them, you may <a href="<?php echo esc_url( wrrapd_drivers_apply_url( '/apply/' ) ); ?>">apply to become a WrapStar</a>. If you prefer to wrap and deliver the same orders yourself, you may <a href="<?php echo esc_url( wrrapd_drivers_apply_url( '/wraprider/' ) ); ?>">apply to become a WrapRider</a>.</p>
				</details>
			</section>

			<section class="wrrapd-wrapstars-dasher-box wrrapd-wrapstars-dasher-box--wide" style="text-align:center;">
				<h2 class="wrrapd-wrapstars-section-title" style="margin-bottom:0.75rem;">Ready when you are</h2>
				<p style="margin:0 0 1.25rem;">Start your JoyRider application today.</p>
				<a class="wrrapd-wrapstars-btn wrrapd-wrapstars-btn--xl" href="<?php echo esc_url( $apply ); ?>">Start your application</a>
			</section>
		</div>
	</div>
	<?php
	return ob_get_clean();
}

function wrrapd_drivers_shortcode_thankyou() {
	ob_start();
	?>
	<div class="wrrapd-wrapstars wrrapd-drivers wrrapd-wrapstars-dasher">
		<section class="wrrapd-wrapstars-dasher-apply-head">
			<p class="wrrapd-wrapstars-dasher-kicker">Application received</p>
			<h1>Thank you for applying</h1>
			<p class="wrrapd-wrapstars-dasher-lead">We have received your JoyRider application. We will be in touch within about <strong>7 days</strong>. Watch for email from <strong><?php echo esc_html( wrrapd_drivers_from_email_address() ); ?></strong>.</p>
		</section>
		<div class="wrrapd-wrapstars-card wrrapd-wrapstars-dasher-thanks wrrapd-wrapstars-dasher-thanks--celebrate">
			<ul>
				<li>Your application is <strong>under review</strong>.</li>
				<li>Decisions are typically made within <strong>about 7 days</strong>.</li>
				<li>We may contact you for a brief interview.</li>
				<li>If approved, you will receive login credentials to start JoyRider onboarding.</li>
			</ul>
			<p class="wrrapd-wrapstars-dasher-thanks__note">There is no login until you are approved — we will email you when it is time.</p>
			<div class="wrrapd-wrapstars-thanks-actions">
				<a class="wrrapd-wrapstars-btn" href="<?php echo esc_url( wrrapd_drivers_apply_url( '/drive/' ) ); ?>">Back to JoyRider home</a>
				<a class="wrrapd-wrapstars-btn wrrapd-wrapstars-btn--ghost" href="<?php echo esc_url( wrrapd_drivers_apply_url( '/' ) ); ?>">WrapStar applications</a>
				<a class="wrrapd-wrapstars-btn wrrapd-wrapstars-btn--ghost" href="https://wrrapd.com/">Visit wrrapd.com</a>
			</div>
		</div>
	</div>
	<?php
	return ob_get_clean();
}

function wrrapd_drivers_shortcode_login() {
	$err   = $GLOBALS['wrrapd_drv_login_error'] ?? '';
	$greet = isset( $_GET['greet'] ) ? sanitize_text_field( wp_unslash( $_GET['greet'] ) ) : '';
	$redir = isset( $_GET['redirect_to'] ) ? esc_url_raw( wp_unslash( $_GET['redirect_to'] ) ) : ( function_exists( 'wrrapd_drivers_courier_app_url' ) ? wrrapd_drivers_courier_app_url() : '' );
	$expired = isset( $_GET['invite_expired'] );
	$ob_url  = function_exists( 'wrrapd_onboarding_login_url' )
		? wrrapd_onboarding_login_url( wrrapd_drivers_pros_url( '/driver-onboarding/' ) )
		: wrrapd_drivers_portal_login_url();
	ob_start();
	?>
	<div class="wrrapd-wrapstars wrrapd-drivers">
		<div class="wrrapd-wrapstars-card wrrapd-wrapstars-login">
			<h1>JoyRider portal login</h1>
			<p>For activated JoyRiders. Still finishing onboarding? <a href="<?php echo esc_url( $ob_url ); ?>">Sign in to onboarding</a>.</p>
			<?php if ( $greet ) : ?><p>Welcome, <?php echo esc_html( $greet ); ?>.</p><?php endif; ?>
			<?php if ( $expired ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err">Your invitation expired. Contact us to resend.</div><?php endif; ?>
			<?php if ( $err ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $err ); ?></div><?php endif; ?>
			<form method="post" class="wrrapd-wrapstars-form">
				<?php wp_nonce_field( 'wrrapd_drv_login', 'wrrapd_drv_nonce' ); ?>
				<input type="hidden" name="wrrapd_drv_action" value="portal_login" />
				<input type="hidden" name="redirect_to" value="<?php echo esc_attr( $redir ); ?>" />
				<label>Email <input type="email" name="email" required autocomplete="username" /></label>
				<label>Password <input type="password" name="password" required autocomplete="current-password" /></label>
				<button type="submit" class="wrrapd-wrapstars-btn">Log in</button>
			</form>
		</div>
	</div>
	<?php
	return ob_get_clean();
}

function wrrapd_drivers_shortcode_decline() {
	$app_id = isset( $_GET['app'] ) ? (int) $_GET['app'] : 0;
	$token  = isset( $_GET['token'] ) ? sanitize_text_field( wp_unslash( $_GET['token'] ) ) : '';
	$result = $GLOBALS['wrrapd_drv_decline_result'] ?? null;
	ob_start();
	?>
	<div class="wrrapd-wrapstars wrrapd-drivers">
		<div class="wrrapd-wrapstars-card">
			<h1>Decline JoyRider offer</h1>
			<?php if ( is_array( $result ) && ! empty( $result['ok'] ) ) : ?>
				<p>Your invitation has been declined. Thank you for letting us know.</p>
			<?php elseif ( is_array( $result ) && empty( $result['ok'] ) ) : ?>
				<div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $result['error'] ?? 'Could not decline.' ); ?></div>
			<?php else : ?>
				<p>If you have decided not to join as a JoyRider, you may decline below. No login required.</p>
				<form method="post" class="wrrapd-wrapstars-form">
					<?php wp_nonce_field( 'wrrapd_drv_decline', 'wrrapd_drv_nonce' ); ?>
					<input type="hidden" name="wrrapd_drv_action" value="decline_offer" />
					<input type="hidden" name="app" value="<?php echo esc_attr( (string) $app_id ); ?>" />
					<input type="hidden" name="token" value="<?php echo esc_attr( $token ); ?>" />
					<label>Optional note
						<textarea name="decline_note" rows="3"></textarea>
					</label>
					<button type="submit" class="wrrapd-wrapstars-btn">Decline this offer</button>
				</form>
			<?php endif; ?>
		</div>
	</div>
	<?php
	return ob_get_clean();
}

function wrrapd_drivers_shortcode_onboarding( $atts ) {
	$atts = shortcode_atts( array( 'step' => '' ), $atts, 'wrrapd_driver_onboarding' );
	if ( ! is_user_logged_in() || ! wrrapd_drivers_is_onboarding_eligible_user( get_current_user_id() ) ) {
		return '<p class="wrrapd-wrapstars-alert">Please <a href="' . esc_url( wrrapd_drivers_portal_login_url() ) . '">log in</a>.</p>';
	}
	if ( wrrapd_drivers_user_must_change_password( get_current_user_id() ) ) {
		return wrrapd_drivers_render_change_password_gate();
	}
	$app = wrrapd_drivers_get_application_by_user( get_current_user_id() );
	if ( ! $app || (string) wrrapd_drivers_get_meta( $app->ID, 'status' ) !== 'approved' ) {
		$status = $app ? wrrapd_drivers_get_meta( $app->ID, 'status' ) : '';
		if ( $status === 'active' ) {
			return '<div class="wrrapd-wrapstars-card"><p>Your JoyRider account is active. <a href="' . esc_url( wrrapd_drivers_courier_app_url() ) . '">Open the JoyRider app</a>.</p></div>';
		}
		return '<p class="wrrapd-wrapstars-alert">Onboarding is available after approval.</p>';
	}
	$step = sanitize_text_field( (string) $atts['step'] );
	if ( $step === '' ) {
		$step = wrrapd_drivers_detect_onboarding_step_from_uri();
	}
	if ( ! wrrapd_drivers_can_access_step( $app->ID, $step ) ) {
		$steps = array_keys( wrrapd_drivers_onboarding_steps() );
		foreach ( $steps as $s ) {
			if ( ! wrrapd_drivers_step_complete( $app->ID, $s ) ) {
				wp_safe_redirect( wrrapd_drivers_onboarding_step_url( $s ) );
				exit;
			}
		}
	}
	$labels = wrrapd_drivers_onboarding_steps();
	ob_start();
	?>
	<div class="wrrapd-wrapstars wrrapd-drivers wrrapd-wrapstars-onboarding">
		<aside class="wrrapd-wrapstars-ob-nav">
			<p class="wrrapd-wrapstars-ob-nav__title">Onboarding</p>
			<ol>
				<?php foreach ( $labels as $key => $label ) : ?>
					<li class="<?php echo wrrapd_drivers_step_complete( $app->ID, $key ) ? 'is-done' : ( $key === $step ? 'is-current' : '' ); ?>">
						<a href="<?php echo esc_url( wrrapd_drivers_onboarding_step_url( $key ) ); ?>"><?php echo esc_html( $label ); ?></a>
					</li>
				<?php endforeach; ?>
			</ol>
			<div class="wrrapd-wrapstars-onboarding-nav__foot">
				<a href="<?php echo esc_url( wrrapd_drivers_profile_url() ); ?>">Profile</a>
				<a href="mailto:<?php echo esc_attr( wrrapd_drivers_from_email_address() ); ?>">Help</a>
				<a href="<?php echo esc_url( wp_logout_url( wrrapd_drivers_apply_url( '/drive/' ) ) ); ?>">Log out</a>
			</div>
		</aside>
		<main class="wrrapd-wrapstars-ob-main">
			<?php
			if ( $step === 'welcome' ) {
				wrrapd_drivers_render_step_welcome( $app->ID );
			} elseif ( $step === 'agreement' ) {
				if ( function_exists( 'wrrapd_esign_render_clickwrap' ) ) {
					wrrapd_esign_render_clickwrap(
						array(
							'suite'        => 'joyrider',
							'nonce_action' => 'wrrapd_drv_onboarding',
							'nonce_field'  => 'wrrapd_drv_nonce',
							'action_name'  => 'wrrapd_drv_action',
							'action_value' => 'onboarding_step',
							'step'         => 'agreement',
							'accepted'     => wrrapd_drivers_step_complete( $app->ID, 'agreement' ),
							'signed_name'  => (string) wrrapd_drivers_get_meta( $app->ID, 'esign_typed_name' ),
						)
					);
				} else {
					echo '<div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err">Agreement module missing.</div>';
				}
			} elseif ( $step === 'orientation' ) {
				wrrapd_drivers_render_step_orientation( $app->ID );
			} elseif ( $step === 'insurance' ) {
				wrrapd_drivers_render_step_insurance( $app->ID );
			} elseif ( $step === 'activation' ) {
				wrrapd_drivers_render_step_activation( $app->ID );
			} elseif ( $step === 'w9' ) {
				if ( function_exists( 'wrrapd_w9_render' ) ) {
					wrrapd_w9_render(
						array(
							'suite'        => 'joyrider',
							'app_id'       => $app->ID,
							'nonce_action' => 'wrrapd_drv_onboarding',
							'nonce_field'  => 'wrrapd_drv_nonce',
							'action_name'  => 'wrrapd_drv_action',
							'action_value' => 'onboarding_step',
							'step'         => 'w9',
							'next_url'     => wrrapd_drivers_onboarding_step_url( wrrapd_drivers_next_onboarding_step( 'w9' ) ),
						)
					);
				} else {
					echo '<div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err">W-9 module missing.</div>';
				}
			} else {
				wrrapd_drivers_render_step_placeholder( $app->ID, $step );
			}
			if ( function_exists( 'wrrapd_hire_onboarding_pager' ) ) {
				wrrapd_hire_onboarding_pager(
					array_keys( $labels ),
					$step,
					'wrrapd_drivers_onboarding_step_url',
					static function ( $key ) use ( $app ) {
						return wrrapd_drivers_can_access_step( $app->ID, $key );
					}
				);
			}
			?>
		</main>
	</div>
	<?php
	return ob_get_clean();
}

/**
 * JoyRider profile page — /drive/driver-profile/ on the apply host.
 * Summary from the application, documents on file, contact & vehicle (editable), username & password.
 */
function wrrapd_drivers_shortcode_profile() {
	if ( ! wrrapd_drivers_is_portal_host() ) {
		return '';
	}
	if ( ! is_user_logged_in() || ! wrrapd_drivers_is_onboarding_eligible_user( get_current_user_id() ) ) {
		$login = wrrapd_drivers_portal_login_url( wrrapd_drivers_profile_url() );
		return '<div class="wrrapd-wrapstars wrrapd-drivers wrrapd-wrapstars-dasher"><div class="wrrapd-wrapstars-card wrrapd-ws-profile-gate"><h1>Your JoyRider profile</h1><p>Please <a href="' . esc_url( $login ) . '">log in</a> to view your profile.</p><a class="wrrapd-wrapstars-btn" href="' . esc_url( $login ) . '">Log in</a></div></div>';
	}
	$user = wp_get_current_user();
	$app  = wrrapd_drivers_get_application_by_user( $user->ID );
	if ( ! $app ) {
		return '<p class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--info">No application is linked to this account.</p>';
	}
	$id       = (int) $app->ID;
	$status   = (string) wrrapd_drivers_get_meta( $id, 'status' );
	$editable = in_array( $status, array( 'approved', 'active' ), true );
	$errors   = $GLOBALS['wrrapd_drv_profile_errors'] ?? array();
	$ok       = ! empty( $GLOBALS['wrrapd_drv_profile_ok'] );
	$pw_ok    = ! empty( $GLOBALS['wrrapd_drv_profile_pw_ok'] );
	$pw_error = $GLOBALS['wrrapd_drv_profile_pw_error'] ?? '';
	$full     = (string) wrrapd_drivers_get_meta( $id, 'full_name' );
	$greet    = wrrapd_drivers_greeting_name( $id );
	$app_url  = wrrapd_drivers_courier_app_url();
	$app_host = preg_replace( '#^https?://#', '', rtrim( $app_url, '/' ) );

	$fmt = static function ( $iso, $with_time = false ) {
		$ts = $iso !== '' ? strtotime( (string) $iso ) : 0;
		return $ts ? wp_date( $with_time ? 'M j, Y, g:i A' : 'M j, Y', $ts ) : '';
	};
	$submitted  = $fmt( wrrapd_drivers_get_meta( $id, 'submitted_at' ) );
	$approved   = $fmt( wrrapd_drivers_get_meta( $id, 'approved_at' ) );
	$activated  = $fmt( wrrapd_drivers_get_meta( $id, 'activated_at' ) );
	$pw_changed = $fmt( wrrapd_drivers_get_meta( $id, 'password_changed_at' ), true );

	switch ( $status ) {
		case 'active':
			$badge = array( 'Active JoyRider', 'is-active' );
			break;
		case 'approved':
			$badge = array( 'Approved · onboarding', 'is-approved' );
			break;
		case 'interview':
			$badge = array( 'Interview stage', 'is-review' );
			break;
		case 'under_review':
			$badge = array( 'Application under review', 'is-review' );
			break;
		case 'declined':
			$badge = array( 'Invitation declined', 'is-closed' );
			break;
		case 'rejected':
			$badge = array( 'Not selected', 'is-closed' );
			break;
		case 'abandoned':
			$badge = array( 'Scheduling window closed', 'is-closed' );
			break;
		default:
			$badge = array( ucfirst( str_replace( '_', ' ', $status ) ), '' );
	}

	$steps = wrrapd_drivers_onboarding_steps();
	$done  = 0;
	$total = 0;
	foreach ( array_keys( $steps ) as $key ) {
		if ( $key === 'activation' ) {
			continue;
		}
		$total++;
		if ( wrrapd_drivers_step_complete( $id, $key ) ) {
			$done++;
		}
	}
	$docs = array();
	foreach ( array( 'agreement', 'policies', 'background', 'insurance', 'identity', 'w9', 'tax_1099', 'bank_payout' ) as $key ) {
		if ( ! isset( $steps[ $key ] ) ) {
			continue;
		}
		$is_done = wrrapd_drivers_step_complete( $id, $key );
		$docs[]  = array( 'label' => $steps[ $key ], 'ok' => $is_done, 'value' => $is_done ? 'Complete' : 'Pending' );
	}

	$vehicle_labels = array(
		'sedan'     => 'Sedan',
		'suv'       => 'SUV',
		'truck'     => 'Pickup truck',
		'van'       => 'Van',
		'hatchback' => 'Hatchback',
		'other'     => 'Other',
	);
	$vehicle = (string) wrrapd_drivers_get_meta( $id, 'vehicle_type' );

	ob_start();
	?>
	<div class="wrrapd-wrapstars wrrapd-drivers wrrapd-wrapstars-dasher wrrapd-apply-wizard-root wrrapd-ws-profile">
		<section class="wrrapd-wrapstars-dasher-apply-head wrrapd-ws-profile__head">
			<p class="wrrapd-wrapstars-dasher-kicker">JoyRider profile</p>
			<h1><?php echo esc_html( $full !== '' ? $full : $greet ); ?></h1>
			<p class="wrrapd-ws-profile__badges">
				<span class="wrrapd-ws-profile__badge <?php echo esc_attr( $badge[1] ); ?>"><?php echo esc_html( $badge[0] ); ?></span>
				<?php if ( $activated !== '' ) : ?>
					<span class="wrrapd-ws-profile__since">JoyRider since <?php echo esc_html( $activated ); ?></span>
				<?php elseif ( $approved !== '' ) : ?>
					<span class="wrrapd-ws-profile__since">Approved <?php echo esc_html( $approved ); ?></span>
				<?php elseif ( $submitted !== '' ) : ?>
					<span class="wrrapd-ws-profile__since">Applied <?php echo esc_html( $submitted ); ?></span>
				<?php endif; ?>
			</p>
		</section>

		<?php if ( $ok ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--ok">Profile saved.</div><?php endif; ?>
		<?php foreach ( $errors as $err ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $err ); ?></div><?php endforeach; ?>

		<div class="wrrapd-ws-profile__grid">
			<section class="wrrapd-wrapstars-card wrrapd-ws-profile__card">
				<h2>At a glance</h2>
				<dl class="wrrapd-ws-profile__dl">
					<div><dt>Goes by</dt><dd><?php echo esc_html( $greet ); ?></dd></div>
					<div><dt>Status</dt><dd><?php echo esc_html( $badge[0] ); ?></dd></div>
					<?php if ( $submitted !== '' ) : ?><div><dt>Applied</dt><dd><?php echo esc_html( $submitted ); ?></dd></div><?php endif; ?>
					<?php if ( $approved !== '' ) : ?><div><dt>Approved</dt><dd><?php echo esc_html( $approved ); ?></dd></div><?php endif; ?>
					<?php if ( $activated !== '' ) : ?><div><dt>Activated</dt><dd><?php echo esc_html( $activated ); ?></dd></div><?php endif; ?>
					<?php if ( $status === 'approved' && $total > 0 ) : ?>
						<div><dt>Onboarding</dt><dd><?php echo esc_html( $done . ' of ' . $total ); ?> steps complete · <a href="<?php echo esc_url( wrrapd_drivers_apply_url( '/drive/driver-onboarding/' ) ); ?>">Continue</a></dd></div>
					<?php endif; ?>
					<div><dt>Home base</dt><dd><?php echo esc_html( trim( wrrapd_drivers_get_meta( $id, 'city' ) . ', ' . wrrapd_drivers_get_meta( $id, 'state' ) . ' ' . wrrapd_drivers_get_meta( $id, 'postal_code' ) ) ); ?></dd></div>
					<?php if ( $vehicle !== '' ) : ?><div><dt>Vehicle</dt><dd><?php echo esc_html( $vehicle_labels[ $vehicle ] ?? ucfirst( $vehicle ) ); ?></dd></div><?php endif; ?>
					<?php if ( wrrapd_drivers_get_meta( $id, 'availability' ) !== '' ) : ?><div class="is-wide"><dt>Availability</dt><dd><?php echo esc_html( wrrapd_drivers_get_meta( $id, 'availability' ) ); ?></dd></div><?php endif; ?>
					<?php if ( wrrapd_drivers_get_meta( $id, 'delivery_experience' ) !== '' ) : ?><div class="is-wide"><dt>Delivery experience</dt><dd><?php echo esc_html( wrrapd_drivers_get_meta( $id, 'delivery_experience' ) ); ?></dd></div><?php endif; ?>
				</dl>
				<?php if ( $status === 'active' ) : ?>
					<p class="wrrapd-ws-profile__app"><a class="wrrapd-wrapstars-btn" href="<?php echo esc_url( $app_url ); ?>">Open the JoyRider app</a></p>
				<?php endif; ?>
			</section>

			<section class="wrrapd-wrapstars-card wrrapd-ws-profile__card">
				<h2>Documents &amp; payout</h2>
				<ul class="wrrapd-ws-profile__docs">
					<li class="<?php echo wrrapd_drivers_get_meta( $id, 'id_file' ) !== '' ? 'is-ok' : 'is-open'; ?>">
						<span class="wrrapd-ws-profile__mark" aria-hidden="true"><?php echo wrrapd_drivers_get_meta( $id, 'id_file' ) !== '' ? '✓' : '○'; ?></span>
						<span class="wrrapd-ws-profile__doclabel">Driver license</span>
						<span class="wrrapd-ws-profile__docval"><?php echo wrrapd_drivers_get_meta( $id, 'id_file' ) !== '' ? 'On file' : 'Not uploaded'; ?></span>
					</li>
					<li class="<?php echo wrrapd_drivers_get_meta( $id, 'driving_abstract_file' ) !== '' ? 'is-ok' : 'is-open'; ?>">
						<span class="wrrapd-ws-profile__mark" aria-hidden="true"><?php echo wrrapd_drivers_get_meta( $id, 'driving_abstract_file' ) !== '' ? '✓' : '○'; ?></span>
						<span class="wrrapd-ws-profile__doclabel">Driving record / abstract</span>
						<span class="wrrapd-ws-profile__docval"><?php echo wrrapd_drivers_get_meta( $id, 'driving_abstract_file' ) !== '' ? 'On file' : 'Not uploaded'; ?></span>
					</li>
					<?php foreach ( $docs as $doc ) : ?>
						<li class="<?php echo $doc['ok'] ? 'is-ok' : 'is-open'; ?>">
							<span class="wrrapd-ws-profile__mark" aria-hidden="true"><?php echo $doc['ok'] ? '✓' : '○'; ?></span>
							<span class="wrrapd-ws-profile__doclabel"><?php echo esc_html( $doc['label'] ); ?></span>
							<span class="wrrapd-ws-profile__docval"><?php echo esc_html( $doc['value'] ); ?></span>
						</li>
					<?php endforeach; ?>
				</ul>
				<p class="wrrapd-ws-profile__note">Need to update a document or bank account? Email <a href="mailto:<?php echo esc_attr( wrrapd_drivers_from_email_address() ); ?>"><?php echo esc_html( wrrapd_drivers_from_email_address() ); ?></a>.</p>
			</section>
		</div>

		<section class="wrrapd-wrapstars-card wrrapd-ws-profile__card">
			<h2>Contact, mailing &amp; vehicle</h2>
			<?php if ( ! $editable ) : ?><p class="wrrapd-ws-profile__note">Details can be edited after approval.</p><?php endif; ?>
			<form class="wrrapd-wrapstars-form" method="post">
				<?php wp_nonce_field( 'wrrapd_drv_profile', 'wrrapd_drv_nonce' ); ?>
				<input type="hidden" name="wrrapd_drv_action" value="save_profile" />
				<fieldset class="wrrapd-ws-profile__fieldset" <?php disabled( ! $editable ); ?>>
				<div class="ws-field-row ws-field-row--3">
					<div class="ws-field"><label for="dp-first">First name</label><input type="text" id="dp-first" name="first_name" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'first_name' ) ); ?>" required /></div>
					<div class="ws-field"><label for="dp-middle">Middle name</label><input type="text" id="dp-middle" name="middle_name" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'middle_name' ) ); ?>" /></div>
					<div class="ws-field"><label for="dp-last">Last name</label><input type="text" id="dp-last" name="last_name" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'last_name' ) ); ?>" required /></div>
				</div>
				<div class="ws-field-row">
					<div class="ws-field"><label for="dp-nick">Preferred name</label><input type="text" id="dp-nick" name="nickname" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'nickname' ) ); ?>" placeholder="How we greet you" /></div>
					<div class="ws-field"><label for="dp-email">Email address</label><input type="email" id="dp-email" name="email" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'email' ) ); ?>" required /></div>
				</div>
				<div class="ws-field-row">
					<div class="ws-field"><label for="dp-mobile">Mobile phone</label><input type="tel" id="dp-mobile" name="phone_mobile" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'phone_mobile', wrrapd_drivers_get_meta( $id, 'phone' ) ) ); ?>" required /></div>
					<div class="ws-field"><label for="dp-vehicle">Vehicle</label>
						<select id="dp-vehicle" name="vehicle_type">
							<option value="">Select…</option>
							<?php foreach ( $vehicle_labels as $val => $label ) : ?>
								<option value="<?php echo esc_attr( $val ); ?>" <?php selected( $vehicle, $val ); ?>><?php echo esc_html( $label ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>
				</div>
				<div class="ws-field">
					<label for="dp-address">Street address</label>
					<input type="text" id="dp-address" name="address_line1" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'address_line1' ) ); ?>" required />
					<input type="text" id="dp-address2" name="address_line2" class="wrrapd-address-line2" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'address_line2' ) ); ?>" placeholder="Apt, suite, unit, etc. (optional)" />
				</div>
				<div class="ws-field-row ws-field-row--3">
					<div class="ws-field"><label for="dp-city">City</label><input type="text" id="dp-city" name="city" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'city' ) ); ?>" required /></div>
					<div class="ws-field"><label for="dp-zip">ZIP code</label><input type="text" id="dp-zip" name="postal_code" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'postal_code' ) ); ?>" required /></div>
					<div class="ws-field"><label for="dp-state">State</label>
						<?php if ( function_exists( 'wrrapd_drivers_apply_state_options' ) ) : ?>
							<select id="dp-state" name="state" required>
								<?php
								$cur = wrrapd_drivers_get_meta( $id, 'state' );
								if ( function_exists( 'wrrapd_drivers_normalize_application_state' ) ) {
									$cur = wrrapd_drivers_normalize_application_state( $cur, wrrapd_drivers_get_meta( $id, 'postal_code' ) );
								}
								?>
								<?php foreach ( wrrapd_drivers_apply_state_options() as $value => $label ) : ?>
									<?php if ( $value === '' ) { continue; } ?>
									<option value="<?php echo esc_attr( $value ); ?>" <?php selected( $cur, $value ); ?>><?php echo esc_html( $label ); ?></option>
								<?php endforeach; ?>
							</select>
						<?php else : ?>
							<input type="text" id="dp-state" name="state" maxlength="2" value="<?php echo esc_attr( wrrapd_drivers_get_meta( $id, 'state' ) ); ?>" required />
						<?php endif; ?>
					</div>
				</div>
				<?php if ( $editable ) : ?><button type="submit" class="wrrapd-wrapstars-btn">Save profile</button><?php endif; ?>
				</fieldset>
			</form>
		</section>

		<section class="wrrapd-wrapstars-card wrrapd-ws-profile__card" id="account">
			<h2>Username &amp; password</h2>
			<?php if ( $pw_ok ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--ok">Password updated.</div><?php endif; ?>
			<?php if ( $pw_error !== '' ) : ?><div class="wrrapd-wrapstars-alert wrrapd-wrapstars-alert--err"><?php echo esc_html( $pw_error ); ?></div><?php endif; ?>
			<dl class="wrrapd-ws-profile__dl">
				<div><dt>Username</dt><dd><code><?php echo esc_html( $user->user_email ); ?></code></dd></div>
				<div><dt>Password</dt><dd>••••••••••<?php echo $pw_changed !== '' ? ' <span class="wrrapd-ws-profile__muted">· changed ' . esc_html( $pw_changed ) . '</span>' : ''; ?></dd></div>
				<div class="is-wide"><dt>Where to sign in</dt><dd>
					<?php if ( $status === 'active' ) : ?>
						<a href="<?php echo esc_url( $app_url ); ?>"><?php echo esc_html( $app_host ); ?></a> — same email and password.
					<?php else : ?>
						<a href="<?php echo esc_url( wrrapd_drivers_apply_url( '/drive/driver-onboarding/' ) ); ?>">Onboarding</a> for now. Once you are activated, the same email and password open the JoyRider app at <a href="<?php echo esc_url( $app_url ); ?>"><?php echo esc_html( $app_host ); ?></a>.
					<?php endif; ?>
				</dd></div>
			</dl>
			<form class="wrrapd-wrapstars-form wrrapd-ws-profile__pw" method="post">
				<?php wp_nonce_field( 'wrrapd_drv_profile_pw', 'wrrapd_drv_nonce' ); ?>
				<input type="hidden" name="wrrapd_drv_action" value="profile_password" />
				<h3>Change password</h3>
				<div class="ws-field-row ws-field-row--3">
					<div class="ws-field"><label for="dp-pw-current">Current password</label><input type="password" id="dp-pw-current" name="current_password" required autocomplete="current-password" /></div>
					<div class="ws-field"><label for="dp-pw-new">New password</label><input type="password" id="dp-pw-new" name="new_password" required minlength="10" autocomplete="new-password" /></div>
					<div class="ws-field"><label for="dp-pw-confirm">Confirm new password</label><input type="password" id="dp-pw-confirm" name="confirm_password" required minlength="10" autocomplete="new-password" /></div>
				</div>
				<p class="wrrapd-ws-profile__note">At least 10 characters.</p>
				<button type="submit" class="wrrapd-wrapstars-btn wrrapd-wrapstars-btn--secondary">Update password</button>
			</form>
		</section>
	</div>
	<?php
	return ob_get_clean();
}

function wrrapd_drivers_admin_menu() {
	add_menu_page(
		'JoyRiders',
		'JoyRiders',
		'manage_options',
		'wrrapd-drivers',
		'wrrapd_drivers_admin_page',
		'dashicons-car',
		27
	);
}

function wrrapd_drivers_admin_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	if ( isset( $_POST['wrrapd_drv_admin_action'] ) && check_admin_referer( 'wrrapd_drv_admin' ) ) {
		$app_id = (int) ( $_POST['app_id'] ?? 0 );
		$action = sanitize_text_field( wp_unslash( $_POST['wrrapd_drv_admin_action'] ) );
		if ( function_exists( 'wrrapd_drivers_run_admin_action' ) ) {
			wrrapd_drivers_run_admin_action(
				$app_id,
				$action,
				array(
					'admin_notes'   => (string) wp_unslash( $_POST['admin_notes'] ?? '' ),
					'reject_reason' => (string) wp_unslash( $_POST['reject_reason'] ?? '' ),
				)
			);
		}
	}
	$posts = get_posts(
		array(
			'post_type'      => WRRAPD_DRIVERS_CPT,
			'posts_per_page' => 50,
			'post_status'    => 'publish',
			'orderby'        => 'date',
			'order'          => 'DESC',
		)
	);
	echo '<div class="wrap"><h1>JoyRider Applications</h1>';
	echo '<p>Day-to-day hiring: Command Center → Applications (JoyRider filter). This WP screen can also interview, skip interview, approve, or reject.</p>';
	echo '<p>Portal: <strong>apply.wrrapd.com/drive/</strong> · onboarding <strong>pros.wrrapd.com/driver-onboarding/</strong></p>';
	foreach ( $posts as $p ) {
		$id     = (int) $p->ID;
		$status = (string) wrrapd_drivers_get_meta( $id, 'status' );
		$notes  = (string) wrrapd_drivers_get_meta( $id, 'admin_notes' );
		$skip   = wrrapd_drivers_get_meta( $id, 'interview_skipped' ) === '1';
		echo '<div style="background:#fff;border:1px solid #ccc;padding:16px;margin:12px 0;max-width:960px;">';
		echo '<h2>' . esc_html( wrrapd_drivers_get_meta( $id, 'full_name' ) ) . ' <small>#' . $id . ' · ' . esc_html( $status ) . '</small>';
		if ( $skip ) {
			echo ' · <span style="color:#6b21a8;">Interview skipped</span>';
		}
		echo '</h2>';
		echo '<p>' . esc_html( wrrapd_drivers_get_meta( $id, 'email' ) ) . '</p>';
		if ( function_exists( 'wrrapd_drivers_admin_echo_hire_timeline' ) ) {
			wrrapd_drivers_admin_echo_hire_timeline( $id );
		}
		echo '<form method="post">';
		wp_nonce_field( 'wrrapd_drv_admin' );
		echo '<input type="hidden" name="app_id" value="' . $id . '" />';
		echo '<label>Reviewer notes<br/><textarea name="admin_notes" rows="2" style="width:100%;">' . esc_textarea( $notes ) . '</textarea></label><br/>';
		if ( $status === 'under_review' ) {
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="save_notes" class="button">Save notes</button> ';
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="interview" class="button button-primary">Mark for interview</button> ';
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="approve_without_interview" class="button button-primary" onclick="return confirm(\'Approve this JoyRider without an interview? They will receive login credentials immediately.\');">Approve without interview</button> ';
			echo '<textarea name="reject_reason" placeholder="Rejection reason" rows="2" style="width:100%;margin:8px 0;"></textarea>';
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="reject" class="button">Reject</button>';
		} elseif ( $status === 'interview' ) {
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="save_notes" class="button">Save notes</button> ';
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="approve" class="button button-primary">Passed interview — approve</button> ';
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="approve_without_interview" class="button" onclick="return confirm(\'Approve this JoyRider without completing the interview?\');">Approve without interview</button> ';
			echo '<textarea name="reject_reason" placeholder="Rejection reason" rows="2" style="width:100%;margin:8px 0;"></textarea>';
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="reject" class="button">Reject</button>';
		} elseif ( $status === 'approved' ) {
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="activate" class="button button-primary">Activate JoyRider</button> ';
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="reset_to_review" class="button">Reset to under review (test)</button>';
		} elseif ( in_array( $status, array( 'declined', 'rejected', 'abandoned' ), true ) ) {
			echo '<button type="submit" name="wrrapd_drv_admin_action" value="reset_to_review" class="button">Reset to under review (test)</button>';
		} elseif ( $status === 'active' ) {
			if ( wrrapd_drivers_get_meta( $id, 'onboarding_reopened' ) === '1' ) {
				echo '<button type="submit" name="wrrapd_drv_admin_action" value="close_onboarding" class="button">Close onboarding portal</button>';
			} else {
				echo '<button type="submit" name="wrrapd_drv_admin_action" value="reopen_onboarding" class="button" onclick="return confirm(\'Reopen the onboarding portal for this active JoyRider? (Rare — only to re-sign or re-upload a document.)\');">Reopen onboarding portal (rare)</button>';
			}
		}
		echo '</form></div>';
	}
	echo '</div>';
}
