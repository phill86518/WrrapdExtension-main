(function () {
	'use strict';

	/* Holiday flyer: stay until X. Survives reloads through Jan 2, 2027. */
	var STORAGE_KEY = 'wrrapd_gift_popup_dismissed_holiday_2026';
	var SEASON_END_MS = Date.parse('2027-01-02T23:59:59-05:00');
	var OPEN_DELAY_MS = 900;

	var root = document.getElementById('wrrapd-gift-popup');
	if (!root) {
		return;
	}

	var config = window.wrrapdGiftPopup || {};
	var closeBtn = document.getElementById('wrrapd-gift-popup-close');
	var ctaEl = document.getElementById('wrrapd-gift-popup-cta');
	var flyerEl = document.getElementById('wrrapd-gift-popup-flyer');
	var openTimer = null;
	var isOpen = false;
	var watchTimer = null;

	if (ctaEl && config.storeUrl) {
		ctaEl.setAttribute('href', config.storeUrl);
	}
	if (flyerEl && config.flyerUrl) {
		flyerEl.setAttribute('src', config.flyerUrl);
	}

	function seasonActive() {
		return !isNaN(SEASON_END_MS) && Date.now() <= SEASON_END_MS;
	}

	function isDismissed() {
		if (!seasonActive()) {
			return true;
		}
		try {
			return localStorage.getItem(STORAGE_KEY) === '1' || sessionStorage.getItem(STORAGE_KEY) === '1';
		} catch (e) {
			return false;
		}
	}

	function markDismissed() {
		try {
			localStorage.setItem(STORAGE_KEY, '1');
			sessionStorage.setItem(STORAGE_KEY, '1');
		} catch (e) {}
	}

	function openPopup() {
		if (isDismissed() || !seasonActive()) {
			return;
		}
		isOpen = true;
		root.classList.add('is-open');
		root.classList.remove('is-forced-hidden');
		root.setAttribute('aria-hidden', 'false');
		root.style.setProperty('display', 'flex', 'important');
		root.style.setProperty('opacity', '1', 'important');
		root.style.setProperty('pointer-events', 'auto', 'important');
	}

	function closePopup() {
		isOpen = false;
		root.classList.remove('is-open');
		root.setAttribute('aria-hidden', 'true');
		root.style.removeProperty('display');
		root.style.removeProperty('opacity');
		root.style.removeProperty('pointer-events');
		markDismissed();
		if (watchTimer) {
			window.clearInterval(watchTimer);
			watchTimer = null;
		}
	}

	function scheduleOpen() {
		if (isDismissed() || !seasonActive()) {
			return;
		}
		if (openTimer) {
			window.clearTimeout(openTimer);
		}
		openTimer = window.setTimeout(function () {
			openPopup();
			/* Re-assert open if another script toggles html.wrrapd-ext-installed / display. */
			if (watchTimer) {
				window.clearInterval(watchTimer);
			}
			watchTimer = window.setInterval(function () {
				if (isDismissed()) {
					window.clearInterval(watchTimer);
					watchTimer = null;
					return;
				}
				if (!root.classList.contains('is-open') || getComputedStyle(root).display === 'none') {
					openPopup();
				}
			}, 700);
		}, OPEN_DELAY_MS);
	}

	if (closeBtn) {
		closeBtn.addEventListener('click', function (event) {
			event.preventDefault();
			event.stopPropagation();
			closePopup();
		});
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', scheduleOpen);
	} else {
		scheduleOpen();
	}

	window.addEventListener('pageshow', function () {
		if (!isDismissed() && seasonActive()) {
			scheduleOpen();
		}
	});
})();
