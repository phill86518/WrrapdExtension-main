<?php
/**
 * Homepage gift-wrap popup — seasonal paste-a-link splash (holiday flyer, then Valentine's,
 * Easter, Mother's Day, Father's Day, everyday art) + Chrome extension link.
 *
 * Loaded by wrrapd-orders-bridge.php on wrrapd.com front page only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'WRRAPD_GIFT_POPUP_BUILD', '2026-12-20-seasonal-paste-v6' );

/** Set true to hide the homepage gift-wrap intro popup. */
define( 'WRRAPD_GIFT_POPUP_SUSPENDED', false );

/**
 * Western Easter Sunday (Gregorian computus).
 *
 * @param int $year
 * @return string Y-m-d
 */
function wrrapd_gift_popup_easter_ymd( $year ) {
	$y = (int) $year;
	$a = $y % 19;
	$b = intdiv( $y, 100 );
	$c = $y % 100;
	$d = intdiv( $b, 4 );
	$e = $b % 4;
	$f = intdiv( $b + 8, 25 );
	$g = intdiv( $b - $f + 1, 3 );
	$h = ( 19 * $a + $b - $d - $g + 15 ) % 30;
	$i = intdiv( $c, 4 );
	$k = $c % 4;
	$l = ( 32 + 2 * $e + 2 * $i - $h - $k ) % 7;
	$m = intdiv( $a + 11 * $h + 22 * $l, 451 );
	$month = intdiv( $h + $l - 7 * $m + 114, 31 );
	$day   = ( ( $h + $l - 7 * $m + 114 ) % 31 ) + 1;
	return sprintf( '%04d-%02d-%02d', $y, $month, $day );
}

/**
 * Popup art + copy per season. Each season runs until the day after its holiday,
 * then the next one starts — so there is always one active.
 *
 * @return array<string, array<string, string>>
 */
function wrrapd_gift_popup_season_defs() {
	$lede = 'Paste a gift link—we buy it, wrap it by hand, tuck your note under the bow, and deliver it to their door.';
	$img  = 'https://api.wrrapd.com/img/popup/';
	return array(
		'holiday'     => array(
			'art'     => '',
			'pos'     => 'center top',
			'pos_m'   => 'center 42%',
			'eyebrow' => 'Holiday gifting',
			'title'   => 'Stop sending brown boxes. Send a doorstep surprise.',
			'lede'    => $lede,
		),
		'valentines'  => array(
			'art'     => $img . 'wrrapd-popup-valentines.jpg',
			'pos'     => 'center center',
			'pos_m'   => 'center 55%',
			'eyebrow' => 'Valentine\'s Day',
			'title'   => 'Love is in the wrap. Send a doorstep surprise.',
			'lede'    => 'Paste a gift link—we buy it, wrap it by hand, tuck your love note under the bow, add fresh roses if you like, and deliver it to their door.',
		),
		'easter'      => array(
			'art'     => $img . 'wrrapd-popup-easter.jpg',
			'pos'     => 'center center',
			'pos_m'   => 'center 50%',
			'eyebrow' => 'Easter',
			'title'   => 'Spring surprises, beautifully wrapped.',
			'lede'    => $lede,
		),
		'mothers-day' => array(
			'art'     => $img . 'wrrapd-popup-mothers-day.jpg',
			'pos'     => 'center center',
			'pos_m'   => 'center 50%',
			'eyebrow' => 'Mother\'s Day',
			'title'   => 'For the one who always remembered yours.',
			'lede'    => 'Paste a gift link—we buy it, wrap it by hand, tuck your note under the bow, add fresh flowers she\'ll love, and deliver it to her door.',
		),
		'fathers-day' => array(
			'art'     => $img . 'wrrapd-popup-fathers-day.jpg',
			'pos'     => 'center center',
			'pos_m'   => 'center 50%',
			'eyebrow' => 'Father\'s Day',
			'title'   => 'Dad deserves better than a shipping bag.',
			'lede'    => 'Paste a gift link—we buy it, wrap it by hand, tuck your note under the bow, and deliver it to his door.',
		),
		'everyday'    => array(
			'art'     => $img . 'wrrapd-popup-everyday.jpg',
			'pos'     => 'center center',
			'pos_m'   => 'center 55%',
			'eyebrow' => 'Birthdays & every occasion',
			'title'   => 'Stop sending brown boxes. Send a doorstep surprise.',
			'lede'    => $lede,
		),
	);
}

/**
 * Active popup season for "now" (Eastern). `?wrrapd_popup_season=valentines` previews one.
 *
 * @return array<string, string> Season def plus `key`, `end` (ISO), `storage`.
 */
function wrrapd_gift_popup_season( $at = null ) {
	static $cached = null;
	if ( $at === null && $cached !== null ) {
		return $cached;
	}
	$tz   = new DateTimeZone( 'America/New_York' );
	$now  = new DateTimeImmutable( $at === null ? 'now' : (string) $at, $tz );
	$y    = (int) $now->format( 'Y' );
	$defs = wrrapd_gift_popup_season_defs();

	$day_after = static function ( $ymd ) use ( $tz ) {
		return ( new DateTimeImmutable( $ymd . ' 23:59:59', $tz ) )->modify( '+1 day' );
	};
	$nth_sunday = static function ( $ordinal, $month ) use ( $y, $tz ) {
		return ( new DateTimeImmutable( $y . '-01-01', $tz ) )->modify( $ordinal . ' sunday of ' . $month . ' ' . $y )->format( 'Y-m-d' );
	};

	$schedule = array(
		array( 'holiday', new DateTimeImmutable( $y . '-01-02 23:59:59', $tz ), $y - 1 ),
		array( 'valentines', $day_after( $y . '-02-14' ), $y ),
		array( 'easter', $day_after( wrrapd_gift_popup_easter_ymd( $y ) ), $y ),
		array( 'mothers-day', $day_after( $nth_sunday( 'second', 'may' ) ), $y ),
		array( 'fathers-day', $day_after( $nth_sunday( 'third', 'june' ) ), $y ),
		array( 'everyday', new DateTimeImmutable( $y . '-11-11 23:59:59', $tz ), $y ),
		array( 'holiday', new DateTimeImmutable( ( $y + 1 ) . '-01-02 23:59:59', $tz ), $y ),
	);

	$pick = $schedule[ count( $schedule ) - 1 ];
	foreach ( $schedule as $row ) {
		if ( $now <= $row[1] ) {
			$pick = $row;
			break;
		}
	}

	// phpcs:ignore WordPress.Security.NonceVerification.Recommended
	$preview = ( $at === null && isset( $_GET['wrrapd_popup_season'] ) ) ? sanitize_key( wp_unslash( $_GET['wrrapd_popup_season'] ) ) : '';
	if ( $preview !== '' && isset( $defs[ $preview ] ) ) {
		foreach ( $schedule as $row ) {
			if ( $row[0] === $preview && $row[1] >= $now ) {
				$pick = $row;
				break;
			}
		}
		$pick = array( $preview, $pick[0] === $preview ? $pick[1] : $now->modify( '+1 day' ), $y );
	}

	$def            = $defs[ $pick[0] ];
	$def['key']     = $pick[0];
	$def['end']     = $pick[1]->format( DATE_ATOM );
	$def['storage'] = 'wrrapd_gift_popup_dismissed_' . ( $pick[0] === 'holiday' ? 'paste_holiday' : str_replace( '-', '_', $pick[0] ) ) . '_' . (int) $pick[2];
	if ( $at === null ) {
		$cached = $def;
	}
	return $def;
}

/**
 * Homepage HTML is page-cached; flush once when the season changes so the new art shows the same day.
 */
function wrrapd_gift_popup_flush_on_season_change() {
	$key = wrrapd_gift_popup_season( 'now' )['key'];
	if ( get_option( 'wrrapd_gift_popup_season_seen' ) === $key ) {
		return;
	}
	update_option( 'wrrapd_gift_popup_season_seen', $key, false );
	if ( function_exists( 'w3tc_flush_all' ) ) {
		w3tc_flush_all();
	}
}
add_action( 'init', 'wrrapd_gift_popup_flush_on_season_change', 20 );

/**
 * Popup art for the active season (holiday flyer or seasonal photo).
 *
 * @return string URL.
 */
function wrrapd_gift_wrap_popup_flyer_url() {
	$season = wrrapd_gift_popup_season();
	if ( ! empty( $season['art'] ) ) {
		$url = (string) $season['art'];
	} elseif ( defined( 'WRRAPD_GIFT_POPUP_FLYER' ) && WRRAPD_GIFT_POPUP_FLYER !== '' ) {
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
				'build'      => WRRAPD_GIFT_POPUP_BUILD,
				'flyerUrl'   => wrrapd_gift_wrap_popup_flyer_url(),
				'season'     => wrrapd_gift_popup_season()['key'],
				'seasonEnd'  => wrrapd_gift_popup_season()['end'],
				'storageKey' => wrrapd_gift_popup_season()['storage'],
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

	$flyer  = wrrapd_gift_wrap_popup_flyer_url();
	$season = wrrapd_gift_popup_season();
	$store  = function_exists( 'wrrapd_chrome_extension_install_url' )
		? wrrapd_chrome_extension_install_url()
		: 'https://chromewebstore.google.com/detail/wrrapd/lobngnjcjeimefihnobdmocicopikoip';
	$art_style = '--wgp-art-pos:' . $season['pos'] . ';--wgp-art-pos-m:' . $season['pos_m'] . ';';
	?>
	<div id="wrrapd-gift-popup" class="wrrapd-gift-popup wrrapd-gift-popup--paste wrrapd-gift-popup--<?php echo esc_attr( $season['key'] ); ?>" style="<?php echo esc_attr( $art_style ); ?>" aria-hidden="true" role="dialog" aria-modal="true" aria-labelledby="wrrapd-gift-popup-title">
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
				<p class="wrrapd-gift-popup__eyebrow"><?php echo esc_html( $season['eyebrow'] ); ?></p>
				<h2 class="wrrapd-gift-popup__title" id="wrrapd-gift-popup-title"><?php echo esc_html( $season['title'] ); ?></h2>
				<p class="wrrapd-gift-popup__lede"><?php echo esc_html( $season['lede'] ); ?></p>
				<form class="wrrapd-gift-popup__form" id="wrrapd-gift-popup-form" action="<?php echo esc_url( home_url( '/buy/' ) ); ?>" method="get" novalidate>
					<label class="wrrapd-gift-popup__label" for="wrrapd-gift-popup-zip"><?php esc_html_e( 'Giftee / gift-recipient\'s zip code:', 'wrrapd' ); ?></label>
					<input class="wrrapd-gift-popup__input wrrapd-gift-popup__input--zip" id="wrrapd-gift-popup-zip" name="zip" type="text" inputmode="numeric" maxlength="10" autocomplete="postal-code" placeholder="ZIP" />
					<label class="wrrapd-gift-popup__label" for="wrrapd-gift-popup-link"><?php esc_html_e( 'Paste your gift\'s product link:', 'wrrapd' ); ?></label>
					<input class="wrrapd-gift-popup__input" id="wrrapd-gift-popup-link" name="link" type="url" inputmode="url" autocomplete="off" placeholder="https://" />
					<input type="hidden" name="utm_source" value="wrrapd.com" />
					<input type="hidden" name="utm_medium" value="popup" />
					<input type="hidden" name="utm_campaign" value="<?php echo esc_attr( $season['key'] . '-paste-popup' ); ?>" />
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
