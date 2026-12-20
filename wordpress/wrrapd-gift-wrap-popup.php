<?php
/**
 * Homepage gift-wrap popup — holiday paste-a-link splash (flyer art) + Chrome extension link.
 *
 * Loaded by wrrapd-orders-bridge.php on wrrapd.com front page only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'WRRAPD_GIFT_POPUP_BUILD', '2026-12-20-holiday-paste-v4' );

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
	<div id="wrrapd-gift-popup" class="wrrapd-gift-popup wrrapd-gift-popup--paste" aria-hidden="true" role="dialog" aria-modal="true" aria-labelledby="wrrapd-gift-popup-title">
		<div class="wrrapd-gift-popup__panel">
			<button type="button" class="wrrapd-gift-popup__close" id="wrrapd-gift-popup-close" aria-label="<?php esc_attr_e( 'Close', 'wrrapd' ); ?>">&times;</button>
			<div class="wrrapd-gift-popup__art" aria-hidden="true">
				<img
					class="wrrapd-gift-popup__flyer"
					id="wrrapd-gift-popup-flyer"
					src="<?php echo esc_url( $flyer ); ?>"
					width="682"
					height="1024"
					alt=""
					decoding="async"
				/>
			</div>
			<div class="wrrapd-gift-popup__body">
				<p class="wrrapd-gift-popup__eyebrow"><?php esc_html_e( 'Holiday gifting', 'wrrapd' ); ?></p>
				<h2 class="wrrapd-gift-popup__title" id="wrrapd-gift-popup-title"><?php esc_html_e( 'Stop sending brown boxes. Send a doorstep surprise.', 'wrrapd' ); ?></h2>
				<p class="wrrapd-gift-popup__lede"><?php esc_html_e( 'Paste a gift link—we buy it, wrap it by hand, tuck your note under the bow, and deliver it to their door.', 'wrrapd' ); ?></p>
				<form class="wrrapd-gift-popup__form" id="wrrapd-gift-popup-form" action="<?php echo esc_url( home_url( '/buy/' ) ); ?>" method="get" novalidate>
					<label class="wrrapd-gift-popup__label" for="wrrapd-gift-popup-zip"><?php esc_html_e( 'Giftee / gift-recipient\'s zip code:', 'wrrapd' ); ?></label>
					<input class="wrrapd-gift-popup__input wrrapd-gift-popup__input--zip" id="wrrapd-gift-popup-zip" name="zip" type="text" inputmode="numeric" maxlength="10" autocomplete="postal-code" placeholder="ZIP" />
					<label class="wrrapd-gift-popup__label" for="wrrapd-gift-popup-link"><?php esc_html_e( 'Paste your gift\'s product link:', 'wrrapd' ); ?></label>
					<input class="wrrapd-gift-popup__input" id="wrrapd-gift-popup-link" name="link" type="url" inputmode="url" autocomplete="off" placeholder="https://" />
					<input type="hidden" name="utm_source" value="wrrapd.com" />
					<input type="hidden" name="utm_medium" value="popup" />
					<input type="hidden" name="utm_campaign" value="holiday-paste-popup" />
					<button type="submit" class="wrrapd-gift-popup__submit"><?php esc_html_e( 'Gift-wrap this item', 'wrrapd' ); ?></button>
					<p class="wrrapd-gift-popup__out" aria-live="polite"></p>
				</form>
				<a class="wrrapd-gift-popup__ext" id="wrrapd-gift-popup-cta" href="<?php echo esc_url( $store ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Shop a lot? Get the free Chrome extension →', 'wrrapd' ); ?></a>
				<ul class="wrrapd-gift-popup__trust">
					<li><?php esc_html_e( 'Photo on arrival', 'wrrapd' ); ?></li>
					<li><?php esc_html_e( 'Up to 5 stores in one gift', 'wrrapd' ); ?></li>
					<li><?php esc_html_e( 'Fresh flowers optional', 'wrrapd' ); ?></li>
				</ul>
			</div>
		</div>
	</div>
	<?php
}
add_action( 'wp_footer', 'wrrapd_gift_wrap_popup_render', 18 );
