<?php
/**
 * Homepage gift-wrap popup — holiday flyer splash + Chrome extension CTA.
 *
 * Loaded by wrrapd-orders-bridge.php on wrrapd.com front page only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'WRRAPD_GIFT_POPUP_BUILD', '2026-12-07-holiday-flyer-v3' );

/** Set true to hide the homepage gift-wrap intro popup. */
define( 'WRRAPD_GIFT_POPUP_SUSPENDED', false );

/**
 * Holiday flyer image for the homepage popup.
 *
 * @return string URL.
 */
function wrrapd_gift_wrap_popup_flyer_url() {
	if ( defined( 'WRRAPD_GIFT_POPUP_FLYER' ) && WRRAPD_GIFT_POPUP_FLYER !== '' ) {
		$url = (string) WRRAPD_GIFT_POPUP_FLYER;
	} else {
		$local = dirname( __FILE__ ) . '/wrrapd-holiday-flyer.jpg';
		if ( is_readable( $local ) ) {
			$url = plugin_dir_url( __FILE__ ) . 'wrrapd-holiday-flyer.jpg';
		} else {
			$url = 'https://api.wrrapd.com/img/og/wrrapd-holiday-flyer.jpg';
		}
	}
	$sep = ( strpos( $url, '?' ) === false ) ? '?' : '&';
	return esc_url( $url . $sep . 'v=' . rawurlencode( (string) WRRAPD_GIFT_POPUP_BUILD ) );
}

/**
 * @return bool
 */
function wrrapd_should_show_gift_wrap_popup() {
	if ( defined( 'WRRAPD_GIFT_POPUP_SUSPENDED' ) && WRRAPD_GIFT_POPUP_SUSPENDED ) {
		return false;
	}
	if ( is_admin() || is_paged() ) {
		return false;
	}
	return is_front_page() || is_home();
}

/**
 * Enqueue popup assets on the homepage.
 */
function wrrapd_gift_wrap_popup_enqueue_assets() {
	if ( ! wrrapd_should_show_gift_wrap_popup() ) {
		return;
	}

	$dir = dirname( __FILE__ );
	$url = plugin_dir_url( __FILE__ );

	$css_path = $dir . '/wrrapd-gift-wrap-popup.css';
	if ( is_readable( $css_path ) ) {
		wp_enqueue_style(
			'wrrapd-gift-wrap-popup',
			$url . 'wrrapd-gift-wrap-popup.css',
			array(),
			WRRAPD_GIFT_POPUP_BUILD
		);
	}

	$js_path = $dir . '/wrrapd-gift-wrap-popup.js';
	if ( is_readable( $js_path ) ) {
		wp_enqueue_script(
			'wrrapd-gift-wrap-popup',
			$url . 'wrrapd-gift-wrap-popup.js',
			array(),
			WRRAPD_GIFT_POPUP_BUILD,
			true
		);
		wp_localize_script(
			'wrrapd-gift-wrap-popup',
			'wrrapdGiftPopup',
			array(
				'build'    => WRRAPD_GIFT_POPUP_BUILD,
				'flyerUrl' => wrrapd_gift_wrap_popup_flyer_url(),
				'storeUrl' => function_exists( 'wrrapd_chrome_extension_install_url' )
					? wrrapd_chrome_extension_install_url()
					: 'https://chromewebstore.google.com/detail/wrrapd/lobngnjcjeimefihnobdmocicopikoip',
			)
		);
	}
}
add_action( 'wp_enqueue_scripts', 'wrrapd_gift_wrap_popup_enqueue_assets', 30 );

/**
 * Popup markup in footer (homepage only).
 */
function wrrapd_gift_wrap_popup_render() {
	if ( ! wrrapd_should_show_gift_wrap_popup() ) {
		return;
	}

	$flyer = wrrapd_gift_wrap_popup_flyer_url();
	$store = function_exists( 'wrrapd_chrome_extension_install_url' )
		? wrrapd_chrome_extension_install_url()
		: 'https://chromewebstore.google.com/detail/wrrapd/lobngnjcjeimefihnobdmocicopikoip';
	?>
	<div id="wrrapd-gift-popup" class="wrrapd-gift-popup wrrapd-gift-popup--flyer" aria-hidden="true" role="dialog" aria-modal="true" aria-label="<?php esc_attr_e( 'Holiday gift-wrapping with Wrrapd', 'wrrapd' ); ?>">
		<div class="wrrapd-gift-popup__panel">
			<button type="button" class="wrrapd-gift-popup__close" id="wrrapd-gift-popup-close" aria-label="<?php esc_attr_e( 'Close', 'wrrapd' ); ?>">&times;</button>
			<a class="wrrapd-gift-popup__flyer-link" id="wrrapd-gift-popup-cta" href="<?php echo esc_url( $store ); ?>" target="_blank" rel="noopener noreferrer">
				<img
					class="wrrapd-gift-popup__flyer"
					id="wrrapd-gift-popup-flyer"
					src="<?php echo esc_url( $flyer ); ?>"
					width="682"
					height="1024"
					alt="<?php esc_attr_e( 'Skip the holiday wrapping chaos — shop your favorite stores and Wrrapd wraps the magic. Get started free at wrrapd.com.', 'wrrapd' ); ?>"
					decoding="async"
				/>
			</a>
		</div>
	</div>
	<?php
}
add_action( 'wp_footer', 'wrrapd_gift_wrap_popup_render', 18 );
