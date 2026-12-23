<?php
/**
 * WrapStars ops API — Command Center (tracking Admin) reviews applications here.
 *
 * Auth: header X-Wrrapd-Wrapstars-Ops-Key (or Authorization: Bearer …)
 * must match WRRAPD_WRAPSTARS_OPS_API_KEY in wp-config.php.
 *
 * Routes (namespace wrrapd/v1):
 *   GET  /applications
 *   GET  /applications/{id}
 *   DELETE /applications/{id}  (permanent; blocked when status is active)
 *   POST /applications/{id}/action  { action, adminNotes?, rejectReason? }
 *
 * @package WrrapdWrapStars
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * @param WP_REST_Request $request Request.
 * @return true|WP_Error
 */
function wrrapd_wrapstars_ops_api_permission( $request ) {
	$expected = '';
	if ( defined( 'WRRAPD_WRAPSTARS_OPS_API_KEY' ) && WRRAPD_WRAPSTARS_OPS_API_KEY !== '' ) {
		$expected = (string) WRRAPD_WRAPSTARS_OPS_API_KEY;
	}
	if ( $expected === '' ) {
		return new WP_Error( 'ops_key_missing', 'WRRAPD_WRAPSTARS_OPS_API_KEY is not configured on WordPress.', array( 'status' => 503 ) );
	}

	$got = '';
	$header = $request->get_header( 'x_wrrapd_wrapstars_ops_key' );
	if ( is_string( $header ) && $header !== '' ) {
		$got = $header;
	}
	if ( $got === '' ) {
		$auth = $request->get_header( 'authorization' );
		if ( is_string( $auth ) && preg_match( '/^Bearer\s+(.+)$/i', $auth, $m ) ) {
			$got = trim( $m[1] );
		}
	}
	if ( $got === '' || ! hash_equals( $expected, $got ) ) {
		return new WP_Error( 'forbidden', 'Invalid ops API key.', array( 'status' => 401 ) );
	}
	return true;
}

/**
 * Run interview / approve / reject / activate / suspend / unsuspend /
 * mark_declined / reinvite / resend_invite / reset_to_review / save_notes.
 *
 * @param int                  $app_id Application post ID.
 * @param string               $action Action slug.
 * @param array<string,string> $opts   admin_notes, reject_reason.
 * @return array{ok:bool,error?:string,status?:string,passwordIssued?:bool}
 */
function wrrapd_wrapstars_run_admin_action( $app_id, $action, $opts = array() ) {
	$app_id = (int) $app_id;
	$app    = get_post( $app_id );
	if ( ! $app || $app->post_type !== WRRAPD_WRAPSTARS_CPT ) {
		return array( 'ok' => false, 'error' => 'Application not found.' );
	}

	$user_id = (int) wrrapd_wrapstars_get_meta( $app_id, 'user_id' );
	$email   = wrrapd_wrapstars_get_meta( $app_id, 'email' );
	$name    = wrrapd_wrapstars_greeting_name( $app_id );
	$action  = sanitize_text_field( (string) $action );
	$notes   = array_key_exists( 'admin_notes', $opts )
		? sanitize_textarea_field( (string) $opts['admin_notes'] )
		: null;
	$reason  = isset( $opts['reject_reason'] ) ? sanitize_textarea_field( (string) $opts['reject_reason'] ) : '';

	if ( $action === 'save_notes' ) {
		wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes !== null ? $notes : '' );
		wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		return array( 'ok' => true, 'status' => wrrapd_wrapstars_get_meta( $app_id, 'status' ) );
	}

	// Ops records the screening partner's result here (portal step only captures consent).
	if ( $action === 'save_bg_status' ) {
		$bg = isset( $opts['bg_status'] ) ? sanitize_key( (string) $opts['bg_status'] ) : '';
		if ( ! in_array( $bg, array( '', 'pending', 'clear', 'review' ), true ) ) {
			return array( 'ok' => false, 'error' => 'Invalid background status.' );
		}
		wrrapd_wrapstars_set_meta( $app_id, 'bg_status', $bg );
		return array( 'ok' => true, 'status' => wrrapd_wrapstars_get_meta( $app_id, 'status' ) );
	}

	if ( $action === 'interview' ) {
		$current_status = (string) wrrapd_wrapstars_get_meta( $app_id, 'status' );
		if ( $current_status !== 'under_review' ) {
			return array(
				'ok'    => false,
				'error' => 'Interview can only be requested from under_review (current: “' . $current_status . '”).',
				'status'=> $current_status,
			);
		}
		wrrapd_wrapstars_set_meta( $app_id, 'status', 'interview' );
		wrrapd_wrapstars_set_meta( $app_id, 'interview_at', gmdate( 'c' ) );
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		wrrapd_iv_send_invite_email( 'wrapstar', $app_id );
		return array( 'ok' => true, 'status' => 'interview' );
	}

	if ( $action === 'resend_interview' ) {
		$current_status = (string) wrrapd_wrapstars_get_meta( $app_id, 'status' );
		if ( $current_status !== 'interview' ) {
			return array( 'ok' => false, 'error' => 'The scheduling email can only be resent while the status is interview.', 'status' => $current_status );
		}
		wrrapd_iv_send_invite_email( 'wrapstar', $app_id, 'resend' );
		wrrapd_wrapstars_set_meta( $app_id, 'interview_resent_at', gmdate( 'c' ) );
		return array( 'ok' => true, 'status' => 'interview' );
	}

	if ( $action === 'approve_without_interview' ) {
		$opts['skip_interview'] = '1';
		$action                 = 'approve';
	}

	if ( $action === 'approve' ) {
		$current_status = (string) wrrapd_wrapstars_get_meta( $app_id, 'status' );
		if ( ! in_array( $current_status, array( 'under_review', 'interview' ), true ) ) {
			return array(
				'ok'    => false,
				'error' => 'Already approved or closed — approve cannot run again from status “' . $current_status . '”.',
				'status'=> $current_status,
			);
		}
		$skip_interview = ! empty( $opts['skip_interview'] ) || $current_status === 'under_review';
		if ( $skip_interview ) {
			wrrapd_wrapstars_set_meta( $app_id, 'interview_skipped', '1' );
			wrrapd_wrapstars_set_meta( $app_id, 'interview_skipped_at', gmdate( 'c' ) );
		} else {
			wrrapd_wrapstars_set_meta( $app_id, 'interview_skipped', '0' );
		}
		wrrapd_wrapstars_set_meta( $app_id, 'status', 'approved' );
		wrrapd_wrapstars_set_meta( $app_id, 'approved_at', gmdate( 'c' ) );
		wrrapd_wrapstars_set_meta( $app_id, 'onboarding_step', 'welcome' );
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		$provision = wrrapd_wrapstars_provision_approved_user( $app_id );
		$password_issued = false;
		if ( is_wp_error( $provision ) ) {
			return array(
				'ok'    => false,
				'error' => $provision->get_error_message(),
				'status'=> 'approved',
			);
		}
		wrrapd_wrapstars_send_approval_credentials_email( $app_id, $provision['password'] );
		wrrapd_wrapstars_sync_profile_to_gcs( $app_id );
		$password_issued = true;
		return array( 'ok' => true, 'status' => 'approved', 'passwordIssued' => $password_issued );
	}

	if ( $action === 'reject' ) {
		wrrapd_iv_release_for_app( 'wrapstar', $app_id );
		wrrapd_wrapstars_set_meta( $app_id, 'status', 'rejected' );
		wrrapd_wrapstars_set_meta( $app_id, 'rejected_at', gmdate( 'c' ) );
		wrrapd_wrapstars_set_meta( $app_id, 'reject_reason', $reason );
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		$body_reason = $reason !== '' ? $reason : 'We are unable to move forward with your application at this time.';
		wrrapd_wrapstars_send_email( $email, 'Update on your WrapStar application', "Hi {$name},\n\n{$body_reason}\n" );
		return array( 'ok' => true, 'status' => 'rejected' );
	}

	if ( $action === 'activate' ) {
		$current_status = (string) wrrapd_wrapstars_get_meta( $app_id, 'status' );
		if ( $current_status !== 'approved' ) {
			return array(
				'ok'    => false,
				'error' => 'Activate requires approved status (current: “' . $current_status . '”).',
				'status'=> $current_status,
			);
		}
		wrrapd_wrapstars_set_meta( $app_id, 'status', 'active' );
		wrrapd_wrapstars_set_meta( $app_id, 'activated_at', gmdate( 'c' ) );
		wrrapd_wrapstars_mark_step_complete( $app_id, 'activation' );
		$user_id = (int) wrrapd_wrapstars_get_meta( $app_id, 'user_id' );
		if ( $user_id ) {
			wrrapd_wrapstars_set_user_role( $user_id, 'wrapstar_active' );
			// Onboarding portal is now closed for them: end any open onboarding sessions.
			if ( function_exists( 'wrrapd_wrapstars_destroy_user_sessions' ) ) {
				wrrapd_wrapstars_destroy_user_sessions( $user_id );
			}
		}
		wrrapd_wrapstars_set_meta( $app_id, 'onboarding_reopened', '' );
		wrrapd_wrapstars_set_meta( $app_id, 'onboarding_closed_at', gmdate( 'c' ) );
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		$app_url = function_exists( 'wrrapd_wrapstars_app_url' ) ? wrrapd_wrapstars_app_url() : 'https://wrapstar.wrrapd.com/';
		wrrapd_wrapstars_send_email(
			$email,
			"You're live as a WrapStar",
			"Hi {$name},\n\nYour account is activated. Open the WrapStar app to see your shifts and wrap jobs:\n{$app_url}\n\nSign in with the same email and password you used for onboarding.\n\nYou'll start with lower-value orders. Remember: video proof on every order.\n"
		);
		wrrapd_wrapstars_sync_profile_to_gcs( $app_id );
		return array( 'ok' => true, 'status' => 'active' );
	}

	if ( $action === 'suspend' ) {
		wrrapd_wrapstars_set_meta( $app_id, 'suspended', '1' );
		wrrapd_wrapstars_set_meta( $app_id, 'suspended_at', gmdate( 'c' ) );
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		return array( 'ok' => true, 'status' => wrrapd_wrapstars_get_meta( $app_id, 'status' ) );
	}

	if ( $action === 'unsuspend' ) {
		wrrapd_wrapstars_set_meta( $app_id, 'suspended', '' );
		wrrapd_wrapstars_set_meta( $app_id, 'unsuspended_at', gmdate( 'c' ) );
		return array( 'ok' => true, 'status' => wrrapd_wrapstars_get_meta( $app_id, 'status' ) );
	}

	// Rare: let an active WrapStar back into the onboarding portal (re-sign / re-upload).
	if ( $action === 'reopen_onboarding' ) {
		$current_status = (string) wrrapd_wrapstars_get_meta( $app_id, 'status' );
		if ( $current_status !== 'active' ) {
			return array( 'ok' => false, 'error' => 'Only an active WrapStar can have onboarding reopened.', 'status' => $current_status );
		}
		wrrapd_wrapstars_set_meta( $app_id, 'onboarding_reopened', '1' );
		wrrapd_wrapstars_set_meta( $app_id, 'onboarding_reopened_at', gmdate( 'c' ) );
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		$onboarding_url = function_exists( 'wrrapd_wrapstars_pros_url' ) ? wrrapd_wrapstars_pros_url( '/onboarding/' ) : 'https://pros.wrrapd.com/onboarding/';
		wrrapd_wrapstars_send_email(
			$email,
			'Your Wrrapd onboarding page is open again',
			"Hi {$name},\n\nWe reopened your onboarding page so you can update a document:\n{$onboarding_url}\n\nSign in with your usual email and password. We'll close it again once you're done.\n"
		);
		return array( 'ok' => true, 'status' => 'active', 'onboardingReopened' => true );
	}

	if ( $action === 'close_onboarding' ) {
		wrrapd_wrapstars_set_meta( $app_id, 'onboarding_reopened', '' );
		wrrapd_wrapstars_set_meta( $app_id, 'onboarding_closed_at', gmdate( 'c' ) );
		$user_id = (int) wrrapd_wrapstars_get_meta( $app_id, 'user_id' );
		if ( $user_id && function_exists( 'wrrapd_wrapstars_destroy_user_sessions' ) ) {
			wrrapd_wrapstars_destroy_user_sessions( $user_id );
		}
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		return array( 'ok' => true, 'status' => wrrapd_wrapstars_get_meta( $app_id, 'status' ), 'onboardingReopened' => false );
	}

	if ( $action === 'mark_declined' ) {
		$note = $reason !== '' ? $reason : ( $notes !== null ? $notes : '' );
		$result = wrrapd_wrapstars_mark_offer_declined( $app_id, $note );
		if ( empty( $result['ok'] ) ) {
			return array( 'ok' => false, 'error' => $result['error'] ?? 'Could not mark declined.' );
		}
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
			wrrapd_wrapstars_set_meta( $app_id, 'notes_updated_at', gmdate( 'c' ) );
		}
		return array( 'ok' => true, 'status' => 'declined' );
	}

	if ( $action === 'reinvite' ) {
		$note = $notes !== null ? $notes : '';
		$result = wrrapd_wrapstars_reinvite_declined_offer( $app_id, $note );
		if ( empty( $result['ok'] ) ) {
			return array( 'ok' => false, 'error' => $result['error'] ?? 'Could not re-invite.' );
		}
		return array( 'ok' => true, 'status' => 'approved', 'passwordIssued' => true, 'reinvited' => true );
	}

	if ( $action === 'resend_invite' ) {
		$result = wrrapd_wrapstars_resend_approval_invite( $app_id );
		if ( empty( $result['ok'] ) ) {
			return array( 'ok' => false, 'error' => $result['error'] ?? 'Could not resend invite.' );
		}
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
		}
		return array( 'ok' => true, 'status' => 'approved', 'passwordIssued' => true, 'resent' => true );
	}

	if ( $action === 'reset_to_review' ) {
		wrrapd_iv_release_for_app( 'wrapstar', $app_id );
		$result = wrrapd_wrapstars_reset_application_to_under_review( $app_id );
		if ( empty( $result['ok'] ) ) {
			return array( 'ok' => false, 'error' => $result['error'] ?? 'Could not reset.' );
		}
		if ( $notes !== null ) {
			wrrapd_wrapstars_set_meta( $app_id, 'admin_notes', $notes );
		}
		return array( 'ok' => true, 'status' => 'under_review' );
	}

	return array( 'ok' => false, 'error' => 'Unknown action.' );
}

/**
 * Serialize application for Command Center.
 *
 * @param int $id Post ID.
 * @return array<string,mixed>|null
 */
function wrrapd_wrapstars_ops_serialize_application( $id ) {
	$id  = (int) $id;
	$app = get_post( $id );
	if ( ! $app || $app->post_type !== WRRAPD_WRAPSTARS_CPT ) {
		return null;
	}

	$steps = array_keys( wrrapd_wrapstars_onboarding_steps() );
	$steps_done = array();
	foreach ( $steps as $step ) {
		$steps_done[ $step ] = (bool) wrrapd_wrapstars_step_complete( $id, $step );
	}

	$break = json_decode( (string) wrrapd_wrapstars_get_meta( $id, 'fit_score_breakdown' ), true );
	if ( ! is_array( $break ) ) {
		$break = array();
	}

	return array(
		'id'                         => $id,
		'applicationType'            => 'wrapstar',
		'status'                     => wrrapd_wrapstars_get_meta( $id, 'status' ),
		'suspended'                  => wrrapd_wrapstars_get_meta( $id, 'suspended' ) === '1',
		'fullName'                   => wrrapd_wrapstars_get_meta( $id, 'full_name' ),
		'firstName'                  => wrrapd_wrapstars_get_meta( $id, 'first_name' ),
		'nickname'                   => wrrapd_wrapstars_get_meta( $id, 'nickname' ),
		'lastName'                   => wrrapd_wrapstars_get_meta( $id, 'last_name' ),
		'greetingName'               => wrrapd_wrapstars_greeting_name( $id ),
		'email'                      => wrrapd_wrapstars_get_meta( $id, 'email' ),
		'phoneMobile'                => wrrapd_wrapstars_get_meta( $id, 'phone_mobile', wrrapd_wrapstars_get_meta( $id, 'phone' ) ),
		'phoneWork'                  => wrrapd_wrapstars_get_meta( $id, 'phone_work' ),
		'addressLine1'               => wrrapd_wrapstars_get_meta( $id, 'address_line1' ),
		'addressLine2'               => wrrapd_wrapstars_get_meta( $id, 'address_line2' ),
		'city'                       => wrrapd_wrapstars_get_meta( $id, 'city' ),
		'state'                      => ( static function () use ( $id ) {
			$raw = wrrapd_wrapstars_get_meta( $id, 'state' );
			$zip = wrrapd_wrapstars_get_meta( $id, 'postal_code' );
			$norm = function_exists( 'wrrapd_wrapstars_normalize_application_state' )
				? wrrapd_wrapstars_normalize_application_state( $raw, $zip )
				: strtoupper( (string) $raw );
			if ( $norm !== '' && strtoupper( (string) $raw ) === 'OTHER' ) {
				wrrapd_wrapstars_set_meta( $id, 'state', $norm );
			}
			return $norm !== '' ? $norm : ( strtoupper( (string) $raw ) === 'OTHER' ? '' : $raw );
		} )(),
		'postalCode'                 => wrrapd_wrapstars_get_meta( $id, 'postal_code' ),
		'canDeliver'                 => wrrapd_wrapstars_get_meta( $id, 'can_deliver' ),
		'hasVehicle'                 => wrrapd_wrapstars_get_meta( $id, 'has_vehicle' ),
		'deliveryMaxDistance'        => wrrapd_wrapstars_get_meta( $id, 'delivery_max_distance' ),
		'cleanDrivingRecord'         => wrrapd_wrapstars_get_meta( $id, 'clean_driving_record' ),
		'hasLargeFormatPrinter'      => wrrapd_wrapstars_get_meta( $id, 'has_large_format_printer' ),
		'printerSize'                => wrrapd_wrapstars_get_meta( $id, 'printer_size' ),
		'giftWrappingExperience'     => wrrapd_wrapstars_get_meta( $id, 'gift_wrapping_experience' ),
		'whyWrapstar'                => wrrapd_wrapstars_get_meta( $id, 'why_wrapstar' ),
		'gigPlatforms'               => wrrapd_wrapstars_get_meta( $id, 'gig_platforms' ),
		'businessStructure'          => wrrapd_wrapstars_get_meta( $id, 'business_structure' ),
		'bankAccountReady'           => wrrapd_wrapstars_get_meta( $id, 'bank_account_ready' ),
		'wrrapdPoDailyPickup'        => wrrapd_wrapstars_get_meta( $id, 'wrrapd_po_daily_pickup' ),
		'dedicatedWrapWorkspace'     => wrrapd_wrapstars_get_meta( $id, 'dedicated_wrap_workspace' ),
		'comfortableVideoMonitoring' => wrrapd_wrapstars_get_meta( $id, 'comfortable_video_monitoring' ),
		'deliveryProofReady'         => wrrapd_wrapstars_get_meta( $id, 'delivery_proof_ready' ),
		'fitScore'                   => (int) wrrapd_wrapstars_get_meta( $id, 'fit_score' ),
		'fitScoreBreakdown'          => $break,
		'experienceRationale'        => wrrapd_wrapstars_get_meta( $id, 'experience_score_rationale' ),
		'commitmentRationale'        => wrrapd_wrapstars_get_meta( $id, 'commitment_score_rationale' ),
		'adminNotes'                 => wrrapd_wrapstars_get_meta( $id, 'admin_notes' ),
		'rejectReason'               => wrrapd_wrapstars_get_meta( $id, 'reject_reason' ),
		'declineNote'                => wrrapd_wrapstars_get_meta( $id, 'decline_note' ),
		'declinedAt'                 => wrrapd_wrapstars_get_meta( $id, 'declined_at' ),
		'previousDeclinedAt'         => wrrapd_wrapstars_get_meta( $id, 'previous_declined_at' ),
		'reinvitedAt'                => wrrapd_wrapstars_get_meta( $id, 'reinvited_at' ),
		'reinviteCount'              => (int) wrrapd_wrapstars_get_meta( $id, 'reinvite_count', '0' ),
		'mustChangePassword'         => wrrapd_wrapstars_get_meta( $id, 'must_change_password' ) === '1',
		'onboardingStep'             => wrrapd_wrapstars_get_meta( $id, 'onboarding_step' ),
		'onboardingStepsComplete'    => $steps_done,
		// Data captured by the onboarding portal (2026-09 refresh) for ops verification before Activate.
		'onboarding'                 => array(
			'policiesSignedAt'    => wrrapd_wrapstars_get_meta( $id, 'policies_ack_at' ),
			'policiesSignature'   => wrrapd_wrapstars_get_meta( $id, 'policies_signature' ),
			// ESIGN clickwrap (Uber-style I Accept) for the full contractor agreement suite.
			'esignSuite'          => wrrapd_wrapstars_get_meta( $id, 'esign_suite' ),
			'esignVersion'        => wrrapd_wrapstars_get_meta( $id, 'esign_version' ),
			'esignAcceptedAt'     => wrrapd_wrapstars_get_meta( $id, 'esign_accepted_at' ),
			'esignTypedName'      => wrrapd_wrapstars_get_meta( $id, 'esign_typed_name' ),
			'esignIp'             => wrrapd_wrapstars_get_meta( $id, 'esign_ip' ),
			'esignUa'             => wrrapd_wrapstars_get_meta( $id, 'esign_ua' ),
			'esignDocs'           => wrrapd_wrapstars_get_meta( $id, 'esign_docs' ),
			'esignDocAcks'        => wrrapd_wrapstars_get_meta( $id, 'esign_doc_acks' ),
			'esignMethod'         => wrrapd_wrapstars_get_meta( $id, 'esign_method' ),
			'icSignedAt'          => wrrapd_wrapstars_get_meta( $id, 'ic_signed_at' ),
			'orientationScore'    => wrrapd_wrapstars_get_meta( $id, 'orientation_score' ),
			'bgLegalName'         => wrrapd_wrapstars_get_meta( $id, 'bg_legal_name' ),
			'bgOtherNames'        => wrrapd_wrapstars_get_meta( $id, 'bg_other_names' ),
			'bgConsentAt'         => wrrapd_wrapstars_get_meta( $id, 'bg_consent_at' ),
			'bgStatus'            => wrrapd_wrapstars_get_meta( $id, 'bg_status' ),
			'hasInsuranceFile'    => (bool) wrrapd_wrapstars_get_meta( $id, 'insurance_file' ),
			'insuranceCarrier'    => wrrapd_wrapstars_get_meta( $id, 'insurance_carrier' ),
			'insuranceExpires'    => wrrapd_wrapstars_get_meta( $id, 'insurance_expires' ),
			'hasIdentitySelfie'   => (bool) wrrapd_wrapstars_get_meta( $id, 'identity_selfie_file' ),
			'identityConfirmedAt' => wrrapd_wrapstars_get_meta( $id, 'identity_confirmed_at' ),
			'workspaceAddress'    => wrrapd_wrapstars_get_meta( $id, 'workspace_address', wrrapd_wrapstars_get_meta( $id, 'po_box_address' ) ),
			'workspaceWindows'    => array_values( array_filter( explode( ',', (string) wrrapd_wrapstars_get_meta( $id, 'workspace_windows' ) ) ) ),
			'workspaceAccessNotes' => wrrapd_wrapstars_get_meta( $id, 'workspace_access_notes' ),
			'hasWorkspacePhoto'   => (bool) wrrapd_wrapstars_get_meta( $id, 'workspace_photo_file' ),
			'taxAckAt'            => wrrapd_wrapstars_get_meta( $id, 'tax_ack_at' ),
			'taxEDelivery'        => wrrapd_wrapstars_get_meta( $id, 'tax_e_delivery' ) === '1',
			'payoutMethod'        => wrrapd_wrapstars_get_meta( $id, 'payout_method' ),
			'payoutHolderName'    => wrrapd_wrapstars_get_meta( $id, 'payout_holder_name' ),
			'payoutBankName'      => wrrapd_wrapstars_get_meta( $id, 'payout_bank_name' ),
			'payoutAccountType'   => wrrapd_wrapstars_get_meta( $id, 'payout_account_type' ),
			'payoutRouting'       => wrrapd_wrapstars_get_meta( $id, 'payout_routing' ),
			'payoutAccountLast4'  => wrrapd_wrapstars_get_meta( $id, 'payout_account_last4' ),
			'hasPayoutProof'      => (bool) wrrapd_wrapstars_get_meta( $id, 'payout_proof_file' ),
			'payoutSubmittedAt'   => wrrapd_wrapstars_get_meta( $id, 'payout_submitted_at' ),
		),
		'hasIdFile'                  => (bool) wrrapd_wrapstars_get_meta( $id, 'id_file' ),
		'submittedAt'                => wrrapd_wrapstars_get_meta( $id, 'submitted_at' ),
		'approvedAt'                 => wrrapd_wrapstars_get_meta( $id, 'approved_at' ),
		'inviteSentAt'               => wrrapd_wrapstars_get_meta( $id, 'portal_password_issued_at' ),
		'inviteExpiresAt'            => wrrapd_wrapstars_get_invite_expires_at( $id ),
		'inviteExpiredAt'            => wrrapd_wrapstars_get_meta( $id, 'invite_expired_at' ),
		'activatedAt'                => wrrapd_wrapstars_get_meta( $id, 'activated_at' ),
		'interviewAt'                => wrrapd_wrapstars_get_meta( $id, 'interview_at' ),
		'interviewSlotAt'            => wrrapd_wrapstars_get_meta( $id, 'interview_slot_at' ),
		'interviewBookedAt'          => wrrapd_wrapstars_get_meta( $id, 'interview_booked_at' ),
		'interviewResentAt'          => wrrapd_wrapstars_get_meta( $id, 'interview_resent_at' ),
		'interviewScheduleUrl'       => wrrapd_iv_page_url( 'wrapstar', $id ),
		'interviewSkipped'           => wrrapd_wrapstars_get_meta( $id, 'interview_skipped' ) === '1',
		'interviewSkippedAt'         => wrrapd_wrapstars_get_meta( $id, 'interview_skipped_at' ),
		'rejectedAt'                 => wrrapd_wrapstars_get_meta( $id, 'rejected_at' ),
		'abandonedAt'                => wrrapd_wrapstars_get_meta( $id, 'abandoned_at' ),
		'suspendedAt'                => wrrapd_wrapstars_get_meta( $id, 'suspended_at' ),
		'unsuspendedAt'              => wrrapd_wrapstars_get_meta( $id, 'unsuspended_at' ),
		'notesUpdatedAt'             => wrrapd_wrapstars_get_meta( $id, 'notes_updated_at' ),
		'resetAt'                    => wrrapd_wrapstars_get_meta( $id, 'reset_at' ),
		'passwordChangedAt'          => wrrapd_wrapstars_get_meta( $id, 'password_changed_at' ),
		'portalLastLoginAt'          => wrrapd_wrapstars_get_meta( $id, 'portal_last_login_at' ),
		'portalLoginCount'           => (int) wrrapd_wrapstars_get_meta( $id, 'portal_login_count', '0' ),
		'onboardingReopened'         => wrrapd_wrapstars_get_meta( $id, 'onboarding_reopened' ) === '1',
		'onboardingReopenedAt'       => wrrapd_wrapstars_get_meta( $id, 'onboarding_reopened_at' ),
		'onboardingClosedAt'         => wrrapd_wrapstars_get_meta( $id, 'onboarding_closed_at' ),
		'userId'                     => (int) wrrapd_wrapstars_get_meta( $id, 'user_id' ),
		'createdAt'                  => get_post_time( 'c', true, $app ),
	);
}

function wrrapd_wrapstars_ops_register_rest_routes() {
	register_rest_route(
		'wrrapd/v1',
		'/applications',
		array(
			'methods'             => 'GET',
			'callback'            => 'wrrapd_wrapstars_ops_list_applications',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
		)
	);
	register_rest_route(
		'wrrapd/v1',
		'/applications/(?P<id>\d+)',
		array(
			array(
				'methods'             => 'GET',
				'callback'            => 'wrrapd_wrapstars_ops_get_application',
				'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
			),
			array(
				'methods'             => 'DELETE',
				'callback'            => 'wrrapd_wrapstars_ops_delete_application',
				'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
			),
		)
	);
	register_rest_route(
		'wrrapd/v1',
		'/applications/(?P<id>\d+)/action',
		array(
			'methods'             => 'POST',
			'callback'            => 'wrrapd_wrapstars_ops_application_action',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
		)
	);
	// Contractor portals (wrapstar.wrrapd.com / joyrider.wrrapd.com) verify the WordPress
	// onboarding username + password here, so one set of credentials works everywhere.
	register_rest_route(
		'wrrapd/v1',
		'/portal-auth',
		array(
			'methods'             => 'POST',
			'callback'            => 'wrrapd_wrapstars_ops_portal_auth',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
		)
	);
	// Active contractors manage their password + contact details inside the portal apps
	// (the onboarding site is closed to them after activation).
	register_rest_route(
		'wrrapd/v1',
		'/portal-password',
		array(
			'methods'             => 'POST',
			'callback'            => 'wrrapd_wrapstars_ops_portal_password',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
		)
	);
	register_rest_route(
		'wrrapd/v1',
		'/portal-contact',
		array(
			'methods'             => 'POST',
			'callback'            => 'wrrapd_wrapstars_ops_portal_contact',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
		)
	);
	register_rest_route(
		'wrrapd/v1',
		'/portal-forgot-password',
		array(
			'methods'             => 'POST',
			'callback'            => 'wrrapd_wrapstars_ops_portal_forgot_password',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
		)
	);
	register_rest_route(
		'wrrapd/v1',
		'/portal-reset-password',
		array(
			'methods'             => 'POST',
			'callback'            => 'wrrapd_wrapstars_ops_portal_reset_password',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
		)
	);
}
add_action( 'rest_api_init', 'wrrapd_wrapstars_ops_register_rest_routes' );

/**
 * SiteGround's proxy cache keys on URL only (not the ops key header), so a cached ops or portal
 * response would be served to anyone. Every private wrrapd/v1 route must be no-store.
 *
 * @param WP_HTTP_Response $response
 * @param WP_REST_Server   $server
 * @param WP_REST_Request  $request
 */
function wrrapd_ops_rest_no_store( $response, $server, $request ) {
	$route = (string) $request->get_route();
	if (
		$response instanceof WP_HTTP_Response
		&& preg_match( '#^/wrrapd/v1/(applications|driver-applications|wraprider-applications|interview-calendar|portal-)#', $route )
	) {
		$response->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0, private' );
		$response->header( 'Pragma', 'no-cache' );
		$response->header( 'Expires', 'Wed, 11 Jan 1984 05:00:00 GMT' );
	}
	return $response;
}
add_filter( 'rest_post_dispatch', 'wrrapd_ops_rest_no_store', 10, 3 );

/** Drops ops/portal JSON that the proxy cached before the no-store headers existed. Runs once per site. */
function wrrapd_ops_purge_cached_private_json() {
	$host = strtolower( (string) ( $_SERVER['HTTP_HOST'] ?? '' ) );
	if ( strpos( $host, 'apply.' ) !== 0 || get_option( 'wrrapd_ops_cache_purged' ) === '2026-12-13' ) {
		return;
	}
	$done = array();
	if ( function_exists( 'sg_cachepress_purge_everything' ) ) {
		sg_cachepress_purge_everything();
		$done[] = 'sg_cachepress_purge_everything';
	} elseif ( function_exists( 'sg_cachepress_purge_cache' ) ) {
		sg_cachepress_purge_cache();
		$done[] = 'sg_cachepress_purge_cache';
	}
	if ( ! $done ) {
		return;
	}
	update_option( 'wrrapd_ops_cache_purged', '2026-12-13', false );
	update_option( 'wrrapd_ops_cache_purged_via', implode( ',', $done ) . ' @ ' . gmdate( 'c' ), false );
}
add_action( 'init', 'wrrapd_ops_purge_cached_private_json', 99 );

/**
 * Resolve the WordPress user + active application for a portal self-service call.
 *
 * @param WP_REST_Request $request Request.
 * @return array{user:WP_User,portal:string,app_id:int}|WP_REST_Response
 */
function wrrapd_wrapstars_ops_portal_resolve_active( $request ) {
	$email  = sanitize_email( (string) $request->get_param( 'email' ) );
	$portal = sanitize_key( (string) $request->get_param( 'portal' ) );
	if ( $email === '' || ! in_array( $portal, array( 'wrapstar', 'driver', 'wraprider' ), true ) ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Email and portal are required.' ), 400 );
	}
	$user = get_user_by( 'email', $email );
	if ( ! $user ) {
		$user = get_user_by( 'login', $email );
	}
	if ( ! $user ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Account not found.' ), 404 );
	}
	// Strict per track: each contractor app resolves ONLY its own CPT. A WrapRider is never
	// treated as a WrapStar or JoyRider here (and vice versa).
	$app = null;
	$ok  = false;
	if ( $portal === 'wrapstar' ) {
		$app = wrrapd_wrapstars_get_application_by_user( $user->ID );
		$ok  = $app && wrrapd_wrapstars_get_meta( $app->ID, 'status' ) === 'active' && wrrapd_wrapstars_get_meta( $app->ID, 'suspended' ) !== '1';
	} elseif ( $portal === 'driver' ) {
		$app = function_exists( 'wrrapd_drivers_get_application_by_user' ) ? wrrapd_drivers_get_application_by_user( $user->ID ) : null;
		$ok  = $app && wrrapd_drivers_get_meta( $app->ID, 'status' ) === 'active' && wrrapd_drivers_get_meta( $app->ID, 'suspended' ) !== '1';
	} elseif ( $portal === 'wraprider' ) {
		$app = function_exists( 'wrrapd_wrapriders_get_application_by_user' ) ? wrrapd_wrapriders_get_application_by_user( $user->ID ) : null;
		$ok  = $app && wrrapd_wrapriders_get_meta( $app->ID, 'status' ) === 'active' && wrrapd_wrapriders_get_meta( $app->ID, 'suspended' ) !== '1';
	}
	if ( ! $ok ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'This account is not active.' ), 403 );
	}
	return array( 'user' => $user, 'portal' => $portal, 'app_id' => (int) $app->ID );
}

/** Meta setter for a resolved portal ctx ("wrapstar" | "driver" | "wraprider"). */
function wrrapd_wrapstars_ops_portal_meta_setter( $portal ) {
	if ( $portal === 'driver' ) {
		return 'wrrapd_drivers_set_meta';
	}
	if ( $portal === 'wraprider' ) {
		return 'wrrapd_wrapriders_set_meta';
	}
	return 'wrrapd_wrapstars_set_meta';
}

/** Meta getter for a resolved portal ctx ("wrapstar" | "driver" | "wraprider"). */
function wrrapd_wrapstars_ops_portal_meta_getter( $portal ) {
	if ( $portal === 'driver' ) {
		return 'wrrapd_drivers_get_meta';
	}
	if ( $portal === 'wraprider' ) {
		return 'wrrapd_wrapriders_get_meta';
	}
	return 'wrrapd_wrapstars_get_meta';
}

/**
 * POST /wrrapd/v1/portal-password  { email, portal, currentPassword, newPassword }
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response
 */
function wrrapd_wrapstars_ops_portal_password( $request ) {
	$ctx = wrrapd_wrapstars_ops_portal_resolve_active( $request );
	if ( $ctx instanceof WP_REST_Response ) {
		return $ctx;
	}
	$user    = $ctx['user'];
	$current = (string) $request->get_param( 'currentPassword' );
	$new     = (string) $request->get_param( 'newPassword' );
	if ( $current === '' || ! wp_check_password( $current, $user->user_pass, $user->ID ) ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Current password is incorrect.' ), 401 );
	}
	if ( strlen( $new ) < 10 ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Choose a new password with at least 10 characters.' ), 400 );
	}
	if ( $new === $current ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Pick a password different from your current one.' ), 400 );
	}
	wp_set_password( $new, $user->ID );
	$now = gmdate( 'c' );
	if ( $ctx['portal'] === 'wrapstar' ) {
		wrrapd_wrapstars_set_meta( $ctx['app_id'], 'password_changed_at', $now );
		wrrapd_wrapstars_set_must_change_password( $user->ID, $ctx['app_id'], false );
	} elseif ( $ctx['portal'] === 'wraprider' ) {
		wrrapd_wrapriders_set_meta( $ctx['app_id'], 'password_changed_at', $now );
		if ( function_exists( 'wrrapd_wrapriders_set_must_change_password' ) ) {
			wrrapd_wrapriders_set_must_change_password( $user->ID, $ctx['app_id'], false );
		}
	} else {
		wrrapd_drivers_set_meta( $ctx['app_id'], 'password_changed_at', $now );
		if ( function_exists( 'wrrapd_drivers_set_must_change_password' ) ) {
			wrrapd_drivers_set_must_change_password( $user->ID, $ctx['app_id'], false );
		}
	}
	return new WP_REST_Response( array( 'ok' => true, 'passwordChangedAt' => $now ), 200 );
}

/**
 * POST /wrrapd/v1/portal-contact  { email, portal, nickname?, phoneMobile?, phoneWork?, addressLine1?, addressLine2?, city?, state?, postalCode? }
 *
 * Email (the login) is not editable here — support handles email changes.
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response
 */
function wrrapd_wrapstars_ops_portal_contact( $request ) {
	$ctx = wrrapd_wrapstars_ops_portal_resolve_active( $request );
	if ( $ctx instanceof WP_REST_Response ) {
		return $ctx;
	}
	$app_id = $ctx['app_id'];
	$map    = array(
		'nickname'     => 'nickname',
		'phoneMobile'  => 'phone_mobile',
		'phoneWork'    => 'phone_work',
		'addressLine1' => 'address_line1',
		'addressLine2' => 'address_line2',
		'city'         => 'city',
		'state'        => 'state',
		'postalCode'   => 'postal_code',
	);
	$set = wrrapd_wrapstars_ops_portal_meta_setter( $ctx['portal'] );
	$get = wrrapd_wrapstars_ops_portal_meta_getter( $ctx['portal'] );
	$saved = array();
	foreach ( $map as $param => $meta_key ) {
		$value = $request->get_param( $param );
		if ( $value === null ) {
			continue;
		}
		$value = sanitize_text_field( (string) $value );
		if ( $meta_key === 'state' ) {
			$value = strtoupper( $value );
		}
		call_user_func( $set, $app_id, $meta_key, $value );
		$saved[ $param ] = $value;
	}
	if ( isset( $saved['phoneMobile'] ) ) {
		call_user_func( $set, $app_id, 'phone', $saved['phoneMobile'] );
	}
	$now = gmdate( 'c' );
	call_user_func( $set, $app_id, 'profile_updated_at', $now );
	if ( $ctx['portal'] === 'wrapstar' && function_exists( 'wrrapd_wrapstars_sync_profile_to_gcs' ) ) {
		wrrapd_wrapstars_sync_profile_to_gcs( $app_id );
	}
	return new WP_REST_Response(
		array(
			'ok'               => true,
			'saved'            => $saved,
			'profileUpdatedAt' => $now,
			'contact'          => array(
				'nickname'     => (string) call_user_func( $get, $app_id, 'nickname' ),
				'phoneMobile'  => (string) call_user_func( $get, $app_id, 'phone_mobile' ),
				'phoneWork'    => (string) call_user_func( $get, $app_id, 'phone_work' ),
				'addressLine1' => (string) call_user_func( $get, $app_id, 'address_line1' ),
				'addressLine2' => (string) call_user_func( $get, $app_id, 'address_line2' ),
				'city'         => (string) call_user_func( $get, $app_id, 'city' ),
				'state'        => (string) call_user_func( $get, $app_id, 'state' ),
				'postalCode'   => (string) call_user_func( $get, $app_id, 'postal_code' ),
			),
		),
		200
	);
}

/**
 * Public app host for a password-reset link.
 *
 * @param string $portal wrapstar|driver|wraprider.
 */
function wrrapd_wrapstars_ops_portal_reset_url( $portal, $login, $key ) {
	$hosts = array(
		'wrapstar'  => 'https://wrapstar.wrrapd.com/reset-password',
		'driver'    => 'https://joyrider.wrrapd.com/reset-password',
		'wraprider' => 'https://wraprider.wrrapd.com/reset-password',
	);
	$base = $hosts[ $portal ] ?? $hosts['wrapstar'];
	return $base . '?login=' . rawurlencode( $login ) . '&key=' . rawurlencode( $key );
}

/**
 * Application post for this email on one hire track, any status.
 *
 * @param int    $user_id User ID.
 * @param string $portal  wrapstar|driver|wraprider.
 * @return WP_Post|null
 */
function wrrapd_wrapstars_ops_portal_application( $user_id, $portal ) {
	if ( $portal === 'driver' && function_exists( 'wrrapd_drivers_get_application_by_user' ) ) {
		$app = wrrapd_drivers_get_application_by_user( $user_id );
		return $app ? $app : null;
	}
	if ( $portal === 'wraprider' && function_exists( 'wrrapd_wrapriders_get_application_by_user' ) ) {
		$app = wrrapd_wrapriders_get_application_by_user( $user_id );
		return $app ? $app : null;
	}
	if ( $portal === 'wrapstar' ) {
		$app = wrrapd_wrapstars_get_application_by_user( $user_id );
		return $app ? $app : null;
	}
	return null;
}

/**
 * POST /wrrapd/v1/portal-forgot-password { email, portal }
 *
 * Always reports success for a valid email so the reply does not reveal who has an account.
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response
 */
function wrrapd_wrapstars_ops_portal_forgot_password( $request ) {
	$email  = sanitize_email( (string) $request->get_param( 'email' ) );
	$portal = sanitize_key( (string) $request->get_param( 'portal' ) );
	if ( $email === '' || ! is_email( $email ) || ! in_array( $portal, array( 'wrapstar', 'driver', 'wraprider' ), true ) ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Enter the email on your account.' ), 400 );
	}
	$quiet = new WP_REST_Response( array( 'ok' => true ), 200 );
	$user  = get_user_by( 'email', $email );
	if ( ! $user ) {
		$user = get_user_by( 'login', $email );
	}
	if ( ! $user ) {
		return $quiet;
	}
	$app = wrrapd_wrapstars_ops_portal_application( (int) $user->ID, $portal );
	if ( ! $app ) {
		return $quiet;
	}
	$key = get_password_reset_key( $user );
	if ( is_wp_error( $key ) ) {
		return $quiet;
	}
	$labels = array(
		'wrapstar'  => 'WrapStar',
		'driver'    => 'JoyRider',
		'wraprider' => 'WrapRider',
	);
	$label = $labels[ $portal ];
	$url   = wrrapd_wrapstars_ops_portal_reset_url( $portal, $user->user_login, $key );
	$name  = $user->display_name !== '' ? $user->display_name : $label;
	$body  = "Hi {$name},\n\nUse this link to choose a new password for your {$label} app:\n\n{$url}\n\nThe link works for a limited time. If you did not ask for this, you can ignore this email.\n";
	wrrapd_wrapstars_send_email( $user->user_email, "Reset your {$label} password", $body, false );
	return $quiet;
}

/**
 * POST /wrrapd/v1/portal-reset-password { login, key, newPassword, portal }
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response
 */
function wrrapd_wrapstars_ops_portal_reset_password( $request ) {
	$login  = sanitize_text_field( (string) $request->get_param( 'login' ) );
	$key    = (string) $request->get_param( 'key' );
	$new    = (string) $request->get_param( 'newPassword' );
	$portal = sanitize_key( (string) $request->get_param( 'portal' ) );
	if ( $login === '' || $key === '' || ! in_array( $portal, array( 'wrapstar', 'driver', 'wraprider' ), true ) ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'This reset link is not valid. Ask for a new one.' ), 400 );
	}
	if ( strlen( $new ) < 10 ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Use at least 10 characters.' ), 400 );
	}
	$user = check_password_reset_key( $key, $login );
	if ( is_wp_error( $user ) ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'This reset link has expired. Ask for a new one.' ), 400 );
	}
	$app = wrrapd_wrapstars_ops_portal_application( (int) $user->ID, $portal );
	if ( ! $app ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'This reset link is not valid. Ask for a new one.' ), 400 );
	}
	reset_password( $user, $new );
	$now = gmdate( 'c' );
	if ( $portal === 'wrapstar' ) {
		wrrapd_wrapstars_set_meta( $app->ID, 'password_changed_at', $now );
		wrrapd_wrapstars_set_must_change_password( $user->ID, $app->ID, false );
	} elseif ( $portal === 'wraprider' && function_exists( 'wrrapd_wrapriders_set_meta' ) ) {
		wrrapd_wrapriders_set_meta( $app->ID, 'password_changed_at', $now );
		if ( function_exists( 'wrrapd_wrapriders_set_must_change_password' ) ) {
			wrrapd_wrapriders_set_must_change_password( $user->ID, $app->ID, false );
		}
	} elseif ( function_exists( 'wrrapd_drivers_set_meta' ) ) {
		wrrapd_drivers_set_meta( $app->ID, 'password_changed_at', $now );
		if ( function_exists( 'wrrapd_drivers_set_must_change_password' ) ) {
			wrrapd_drivers_set_must_change_password( $user->ID, $app->ID, false );
		}
	}
	return new WP_REST_Response( array( 'ok' => true ), 200 );
}

/**
 * POST /wrrapd/v1/portal-auth  { email, password, portal?: "wrapstar"|"driver"|"wraprider" }
 *
 * Verifies WordPress credentials (server-to-server, ops key required) and returns which
 * hire roles this person holds plus their current status. Stamps portal_last_login_at.
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response
 */
function wrrapd_wrapstars_ops_portal_auth( $request ) {
	$email    = sanitize_email( (string) $request->get_param( 'email' ) );
	$password = (string) $request->get_param( 'password' );
	$portal   = sanitize_key( (string) $request->get_param( 'portal' ) );
	if ( $email === '' || $password === '' ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Email and password are required.' ), 400 );
	}
	$user = get_user_by( 'email', $email );
	if ( ! $user ) {
		$user = get_user_by( 'login', $email );
	}
	if ( ! $user || ! wp_check_password( $password, $user->user_pass, $user->ID ) ) {
		return new WP_REST_Response( array( 'ok' => false, 'error' => 'Invalid email or password.' ), 401 );
	}

	$now   = gmdate( 'c' );
	$roles = array();

	$ws_app = wrrapd_wrapstars_get_application_by_user( $user->ID );
	if ( $ws_app ) {
		$ws_id = (int) $ws_app->ID;
		// Only an active, unsuspended WrapStar can actually sign in — stamp only then.
		if ( ( $portal === '' || $portal === 'wrapstar' ) && wrrapd_wrapstars_get_meta( $ws_id, 'status' ) === 'active' && wrrapd_wrapstars_get_meta( $ws_id, 'suspended' ) !== '1' ) {
			wrrapd_wrapstars_set_meta( $ws_id, 'portal_last_login_at', $now );
			wrrapd_wrapstars_set_meta( $ws_id, 'portal_login_count', (string) ( (int) wrrapd_wrapstars_get_meta( $ws_id, 'portal_login_count', '0' ) + 1 ) );
		}
		$roles['wrapstar'] = array(
			'applicationId' => $ws_id,
			'status'        => (string) wrrapd_wrapstars_get_meta( $ws_id, 'status' ),
			'suspended'     => wrrapd_wrapstars_get_meta( $ws_id, 'suspended' ) === '1',
			'fullName'      => (string) wrrapd_wrapstars_get_meta( $ws_id, 'full_name' ),
			'greetingName'  => wrrapd_wrapstars_greeting_name( $ws_id ),
			'activatedAt'   => (string) wrrapd_wrapstars_get_meta( $ws_id, 'activated_at' ),
			'mustChangePassword' => wrrapd_wrapstars_user_must_change_password( $user->ID ),
		);
	}

	if ( function_exists( 'wrrapd_drivers_get_application_by_user' ) ) {
		$drv_app = wrrapd_drivers_get_application_by_user( $user->ID );
		if ( $drv_app ) {
			$drv_id = (int) $drv_app->ID;
			if ( ( $portal === '' || $portal === 'driver' ) && wrrapd_drivers_get_meta( $drv_id, 'status' ) === 'active' && wrrapd_drivers_get_meta( $drv_id, 'suspended' ) !== '1' ) {
				wrrapd_drivers_set_meta( $drv_id, 'portal_last_login_at', $now );
				wrrapd_drivers_set_meta( $drv_id, 'portal_login_count', (string) ( (int) wrrapd_drivers_get_meta( $drv_id, 'portal_login_count', '0' ) + 1 ) );
			}
			$roles['driver'] = array(
				'applicationId' => $drv_id,
				'status'        => (string) wrrapd_drivers_get_meta( $drv_id, 'status' ),
				'suspended'     => wrrapd_drivers_get_meta( $drv_id, 'suspended' ) === '1',
				'fullName'      => (string) wrrapd_drivers_get_meta( $drv_id, 'full_name' ),
				'greetingName'  => wrrapd_drivers_greeting_name( $drv_id ),
				'activatedAt'   => (string) wrrapd_drivers_get_meta( $drv_id, 'activated_at' ),
				'mustChangePassword' => function_exists( 'wrrapd_drivers_user_must_change_password' ) ? wrrapd_drivers_user_must_change_password( $user->ID ) : false,
			);
		}
	}

	// WrapRider — own CPT (wrrapd-wrapriders.php), own app (wraprider.wrrapd.com). Reported ONLY
	// in roles.wraprider; never mirrored into the wrapstar / driver slots.
	if ( function_exists( 'wrrapd_wrapriders_get_application_by_user' ) ) {
		$wr_app = wrrapd_wrapriders_get_application_by_user( $user->ID );
		if ( $wr_app ) {
			$wr_id = (int) $wr_app->ID;
			if ( ( $portal === '' || $portal === 'wraprider' ) && wrrapd_wrapriders_get_meta( $wr_id, 'status' ) === 'active' && wrrapd_wrapriders_get_meta( $wr_id, 'suspended' ) !== '1' ) {
				wrrapd_wrapriders_set_meta( $wr_id, 'portal_last_login_at', $now );
				wrrapd_wrapriders_set_meta( $wr_id, 'portal_login_count', (string) ( (int) wrrapd_wrapriders_get_meta( $wr_id, 'portal_login_count', '0' ) + 1 ) );
			}
			$roles['wraprider'] = array(
				'applicationId' => $wr_id,
				'status'        => (string) wrrapd_wrapriders_get_meta( $wr_id, 'status' ),
				'suspended'     => wrrapd_wrapriders_get_meta( $wr_id, 'suspended' ) === '1',
				'fullName'      => (string) wrrapd_wrapriders_get_meta( $wr_id, 'full_name' ),
				'greetingName'  => wrrapd_wrapriders_greeting_name( $wr_id ),
				'activatedAt'   => (string) wrrapd_wrapriders_get_meta( $wr_id, 'activated_at' ),
				'mustChangePassword' => function_exists( 'wrrapd_wrapriders_user_must_change_password' ) ? wrrapd_wrapriders_user_must_change_password( $user->ID ) : false,
				'hireRole'      => 'wraprider',
			);
		}
	}

	return new WP_REST_Response(
		array(
			'ok'          => true,
			'userId'      => (int) $user->ID,
			'email'       => strtolower( (string) $user->user_email ),
			'displayName' => (string) $user->display_name,
			'roles'       => $roles,
			'checkedAt'   => $now,
		),
		200
	);
}

/**
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response
 */
function wrrapd_wrapstars_ops_backfill_other_states() {
	if ( ! function_exists( 'wrrapd_wrapstars_normalize_application_state' ) ) {
		return;
	}
	$posts = get_posts(
		array(
			'post_type'      => WRRAPD_WRAPSTARS_CPT,
			'posts_per_page' => -1,
			'post_status'    => 'any',
			'meta_key'       => '_wrrapd_ws_state',
			'meta_value'     => 'OTHER',
			'fields'         => 'ids',
		)
	);
	foreach ( $posts as $id ) {
		$norm = wrrapd_wrapstars_normalize_application_state(
			'OTHER',
			wrrapd_wrapstars_get_meta( $id, 'postal_code' )
		);
		if ( $norm !== '' ) {
			wrrapd_wrapstars_set_meta( $id, 'state', $norm );
		}
	}
}

function wrrapd_wrapstars_ops_list_applications( $request ) {
	wrrapd_wrapstars_ops_backfill_other_states();
	$status = sanitize_text_field( (string) $request->get_param( 'status' ) );
	$email  = strtolower( trim( sanitize_email( (string) $request->get_param( 'email' ) ) ) );
	$q      = strtolower( trim( sanitize_text_field( (string) $request->get_param( 'q' ) ) ) );
	$meta_query = array();
	if ( $status !== '' && $status !== 'all' ) {
		$meta_query[] = array(
			'key'   => '_wrrapd_ws_status',
			'value' => $status,
		);
	}
	if ( $email !== '' && is_email( $email ) ) {
		$meta_query[] = array(
			'key'   => '_wrrapd_ws_email',
			'value' => $email,
		);
	}

	$posts = get_posts(
		array(
			'post_type'      => WRRAPD_WRAPSTARS_CPT,
			'posts_per_page' => 200,
			'post_status'    => 'publish',
			'meta_query'     => $meta_query,
			'orderby'        => 'date',
			'order'          => 'DESC',
		)
	);

	$apps = array();
	foreach ( $posts as $p ) {
		$row = wrrapd_wrapstars_ops_serialize_application( $p->ID );
		if ( ! $row ) {
			continue;
		}
		if ( $q !== '' ) {
			$hay = strtolower(
				(string) ( $row['fullName'] ?? '' ) . ' ' .
				(string) ( $row['email'] ?? '' ) . ' ' .
				(string) ( $row['phoneMobile'] ?? '' ) . ' ' .
				(string) ( $row['city'] ?? '' )
			);
			if ( strpos( $hay, $q ) === false ) {
				continue;
			}
		}
		$apps[] = $row;
	}

	return new WP_REST_Response(
		array(
			'ok'           => true,
			'applications' => $apps,
			'count'        => count( $apps ),
		),
		200
	);
}

/**
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response|WP_Error
 */
function wrrapd_wrapstars_ops_get_application( $request ) {
	$id  = (int) $request['id'];
	$row = wrrapd_wrapstars_ops_serialize_application( $id );
	if ( ! $row ) {
		return new WP_Error( 'not_found', 'Application not found.', array( 'status' => 404 ) );
	}
	return new WP_REST_Response( array( 'ok' => true, 'application' => $row ), 200 );
}

/**
 * Permanently delete a WrapStar application CPT (duplicates / unused rows).
 * Active hires cannot be deleted from here — use Suspend instead.
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response|WP_Error
 */
function wrrapd_wrapstars_ops_delete_application( $request ) {
	$id   = (int) $request['id'];
	$post = get_post( $id );
	if ( ! $post || $post->post_type !== WRRAPD_WRAPSTARS_CPT ) {
		return new WP_Error( 'not_found', 'Application not found.', array( 'status' => 404 ) );
	}
	$status = (string) wrrapd_wrapstars_get_meta( $id, 'status' );
	if ( $status === 'active' ) {
		return new WP_Error(
			'forbidden',
			'Active applications cannot be deleted. Suspend the contractor instead, or delete only duplicate / unused rows.',
			array( 'status' => 400 )
		);
	}
	$deleted = wp_delete_post( $id, true );
	if ( ! $deleted ) {
		return new WP_Error( 'delete_failed', 'Could not delete application.', array( 'status' => 500 ) );
	}
	return new WP_REST_Response( array( 'ok' => true, 'deleted' => $id ), 200 );
}

/**
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response|WP_Error
 */
function wrrapd_wrapstars_ops_application_action( $request ) {
	$id   = (int) $request['id'];
	$body = $request->get_json_params();
	if ( ! is_array( $body ) ) {
		$body = array();
	}
	$action = sanitize_text_field( (string) ( $body['action'] ?? '' ) );
	$result = wrrapd_wrapstars_run_admin_action(
		$id,
		$action,
		array_filter(
			array(
				'admin_notes'   => array_key_exists( 'adminNotes', $body ) || array_key_exists( 'admin_notes', $body )
					? (string) ( $body['adminNotes'] ?? $body['admin_notes'] ?? '' )
					: null,
				'reject_reason' => (string) ( $body['rejectReason'] ?? $body['reject_reason'] ?? '' ),
				'bg_status'     => (string) ( $body['bgStatus'] ?? $body['bg_status'] ?? '' ),
			),
			static function ( $v ) {
				return $v !== null;
			}
		)
	);
	if ( empty( $result['ok'] ) ) {
		return new WP_Error( 'action_failed', $result['error'] ?? 'Action failed.', array( 'status' => 400 ) );
	}
	$row = wrrapd_wrapstars_ops_serialize_application( $id );
	return new WP_REST_Response(
		array(
			'ok'          => true,
			'result'      => $result,
			'application' => $row,
		),
		200
	);
}

// --- Interview scheduling (one calendar shared by WrapStar, JoyRider and WrapRider) ---
//
// Candidate page: apply.wrrapd.com/interview/?r=<role>&a=<app id>&t=<token>[&slot=YmdHi]
// Ops routes:     GET  /interview-calendar?days=7&offset=0
//                 POST /interview-calendar { action: block|unblock|block_day|unblock_day|cancel, key?, date?, note?, notify? }
// Each slot lives in its own wp_options row `wrrapd_iv_<YmdHi>` (JSON). INSERT IGNORE on the
// unique option_name is what stops two candidates from taking the same time.

/** @return DateTimeZone */
function wrrapd_iv_tz() {
	return new DateTimeZone( 'America/New_York' );
}

/** @return string */
function wrrapd_iv_zoom_url() {
	if ( defined( 'WRRAPD_INTERVIEW_ZOOM_URL' ) && WRRAPD_INTERVIEW_ZOOM_URL !== '' ) {
		return (string) WRRAPD_INTERVIEW_ZOOM_URL;
	}
	return 'https://us02web.zoom.us/j/2804947434?pwd=QThObTNFckZjWGdqK09BWkN3N1FyQT09';
}

/** Slot start times (Eastern, 24h): 12–3 PM and 5–8 PM in 30-minute steps. */
function wrrapd_iv_slot_times() {
	return array( '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30' );
}

/** Candidates may book this many days out, starting today. */
function wrrapd_iv_candidate_days() {
	return 7;
}

/** Earliest bookable slot is this many minutes from now. */
function wrrapd_iv_lead_minutes() {
	return 120;
}

/** @return array<string, array{label:string,cpt:string,prefix:string}> */
function wrrapd_iv_roles() {
	return array(
		'wrapstar'  => array( 'label' => 'WrapStar', 'cpt' => 'WRRAPD_WRAPSTARS_CPT', 'prefix' => 'wrrapd_wrapstars' ),
		'driver'    => array( 'label' => 'JoyRider', 'cpt' => 'WRRAPD_DRIVERS_CPT', 'prefix' => 'wrrapd_drivers' ),
		'wraprider' => array( 'label' => 'WrapRider', 'cpt' => 'WRRAPD_WRAPRIDERS_CPT', 'prefix' => 'wrrapd_wrapriders' ),
	);
}

/**
 * @return array{role:string,label:string,id:int,email:string,name:string,full_name:string,status:string,slot:string}|null
 */
function wrrapd_iv_app( $role, $app_id ) {
	$roles = wrrapd_iv_roles();
	if ( ! isset( $roles[ $role ] ) || ! defined( $roles[ $role ]['cpt'] ) ) {
		return null;
	}
	$r    = $roles[ $role ];
	$id   = (int) $app_id;
	$post = get_post( $id );
	if ( ! $post || $post->post_type !== constant( $r['cpt'] ) ) {
		return null;
	}
	$get   = $r['prefix'] . '_get_meta';
	$greet = $r['prefix'] . '_greeting_name';
	$name  = function_exists( $greet ) ? (string) $greet( $id ) : (string) $get( $id, 'first_name' );
	return array(
		'role'      => $role,
		'label'     => $r['label'],
		'id'        => $id,
		'email'     => (string) $get( $id, 'email' ),
		'name'      => $name,
		'full_name' => (string) $get( $id, 'full_name' ),
		'status'    => (string) $get( $id, 'status' ),
		'slot'      => (string) $get( $id, 'interview_slot' ),
		'interview_email_at' => (string) $get( $id, 'interview_email_at' ),
		'interview_resent_at' => (string) $get( $id, 'interview_resent_at' ),
		'interview_at' => (string) $get( $id, 'interview_at' ),
	);
}

function wrrapd_iv_set_meta( $role, $app_id, $key, $value ) {
	$roles = wrrapd_iv_roles();
	if ( isset( $roles[ $role ] ) ) {
		call_user_func( $roles[ $role ]['prefix'] . '_set_meta', (int) $app_id, $key, $value );
	}
}

function wrrapd_iv_get_meta( $role, $app_id, $key ) {
	$roles = wrrapd_iv_roles();
	return isset( $roles[ $role ] ) ? (string) call_user_func( $roles[ $role ]['prefix'] . '_get_meta', (int) $app_id, $key ) : '';
}

function wrrapd_iv_key_ok( $key ) {
	return is_string( $key ) && preg_match( '/^\d{12}$/', $key ) === 1;
}

/** @return DateTimeImmutable|null */
function wrrapd_iv_key_dt( $key ) {
	if ( ! wrrapd_iv_key_ok( $key ) ) {
		return null;
	}
	$dt = DateTimeImmutable::createFromFormat( '!YmdHi', $key, wrrapd_iv_tz() );
	return $dt ? $dt : null;
}

/** "Monday, December 14 at 12:30 PM ET" */
function wrrapd_iv_label( $key, $format = 'l, F j \a\t g:i A' ) {
	$dt = wrrapd_iv_key_dt( $key );
	return $dt ? $dt->format( $format ) . ' ET' : '';
}

/**
 * Slot keys per Eastern day.
 *
 * @return array<string, string[]> date (Y-m-d) => slot keys
 */
function wrrapd_iv_window( $days, $offset = 0 ) {
	$tz    = wrrapd_iv_tz();
	$today = new DateTimeImmutable( 'today', $tz );
	$out   = array();
	for ( $d = 0; $d < (int) $days; $d++ ) {
		$day = $today->modify( '+' . ( $d + (int) $offset ) . ' days' );
		$out[ $day->format( 'Y-m-d' ) ] = wrrapd_iv_day_keys( $day->format( 'Y-m-d' ) );
	}
	return $out;
}

/** @return string[] */
function wrrapd_iv_day_keys( $date ) {
	$day = DateTimeImmutable::createFromFormat( '!Y-m-d', (string) $date, wrrapd_iv_tz() );
	if ( ! $day ) {
		return array();
	}
	$keys = array();
	foreach ( wrrapd_iv_slot_times() as $t ) {
		list( $h, $m ) = array_map( 'intval', explode( ':', $t ) );
		$keys[]        = $day->setTime( $h, $m )->format( 'YmdHi' );
	}
	return $keys;
}

/** @return array{Afternoon:string[],Evening:string[]} */
function wrrapd_iv_group_keys( $keys ) {
	$out = array( 'Afternoon' => array(), 'Evening' => array() );
	foreach ( $keys as $key ) {
		$out[ (int) substr( $key, 8, 2 ) < 17 ? 'Afternoon' : 'Evening' ][] = $key;
	}
	return $out;
}

function wrrapd_iv_option_name( $key ) {
	return 'wrrapd_iv_' . $key;
}

/** @return array<string, array<string,mixed>> slot key => entry */
function wrrapd_iv_entries() {
	global $wpdb;
	$rows = $wpdb->get_results(
		$wpdb->prepare(
			"SELECT option_name, option_value FROM {$wpdb->options} WHERE option_name LIKE %s",
			$wpdb->esc_like( 'wrrapd_iv_' ) . '%'
		),
		ARRAY_A
	);
	$out = array();
	foreach ( (array) $rows as $row ) {
		$key = substr( (string) $row['option_name'], 10 );
		$val = json_decode( (string) $row['option_value'], true );
		if ( wrrapd_iv_key_ok( $key ) && is_array( $val ) ) {
			$out[ $key ] = $val;
		}
	}
	return $out;
}

/** @return array<string,mixed>|null */
function wrrapd_iv_get_entry( $key ) {
	global $wpdb;
	$raw = $wpdb->get_var(
		$wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", wrrapd_iv_option_name( $key ) )
	);
	$val = $raw !== null ? json_decode( (string) $raw, true ) : null;
	return is_array( $val ) ? $val : null;
}

/** Atomic: true only for the request that created the row. */
function wrrapd_iv_claim( $key, $data ) {
	global $wpdb;
	$done = $wpdb->query(
		$wpdb->prepare(
			"INSERT IGNORE INTO {$wpdb->options} (option_name, option_value, autoload) VALUES (%s, %s, 'no')",
			wrrapd_iv_option_name( $key ),
			wp_json_encode( $data )
		)
	);
	return (int) $done === 1;
}

function wrrapd_iv_release( $key ) {
	global $wpdb;
	$wpdb->delete( $wpdb->options, array( 'option_name' => wrrapd_iv_option_name( $key ) ) );
}

/** open | booked | blocked | past | mine */
function wrrapd_iv_slot_state( $key, $entries, $now, $app = null ) {
	if ( isset( $entries[ $key ] ) ) {
		$e = $entries[ $key ];
		if ( ( $e['type'] ?? '' ) === 'booking' ) {
			if ( $app && ( $e['role'] ?? '' ) === $app['role'] && (int) ( $e['app_id'] ?? 0 ) === (int) $app['id'] ) {
				return 'mine';
			}
			return 'booked';
		}
		return 'blocked';
	}
	$dt = wrrapd_iv_key_dt( $key );
	if ( ! $dt || $dt->getTimestamp() < $now + wrrapd_iv_lead_minutes() * MINUTE_IN_SECONDS ) {
		return 'past';
	}
	return 'open';
}

function wrrapd_iv_token( $role, $app_id ) {
	return substr( hash_hmac( 'sha256', 'wrrapd-interview|' . $role . '|' . (int) $app_id, wp_salt( 'auth' ) ), 0, 32 );
}

function wrrapd_iv_page_url( $role, $app_id, $slot = '' ) {
	$args = array(
		'r' => $role,
		'a' => (int) $app_id,
		't' => wrrapd_iv_token( $role, $app_id ),
	);
	if ( $slot !== '' ) {
		$args['slot'] = $slot;
	}
	$base = function_exists( 'wrrapd_wrapstars_apply_url' ) ? wrrapd_wrapstars_apply_url( '/interview/' ) : home_url( '/interview/' );
	return add_query_arg( $args, $base );
}

function wrrapd_iv_decline_url( $role, $app_id ) {
	return add_query_arg( 'decline', '1', wrrapd_iv_page_url( $role, $app_id ) );
}

/** Hours a candidate has to book after the scheduling email. */
function wrrapd_iv_book_within_hours() {
	return 72;
}

/** Hours after the scheduling email before the 24-hour reminder. */
function wrrapd_iv_reminder_after_hours() {
	return 48;
}

function wrrapd_iv_google_calendar_url( $key ) {
	$start = wrrapd_iv_key_dt( $key );
	if ( ! $start ) {
		return '';
	}
	$utc = new DateTimeZone( 'UTC' );
	$s   = $start->setTimezone( $utc );
	$e   = $s->modify( '+30 minutes' );
	return add_query_arg(
		array(
			'action'   => 'TEMPLATE',
			'text'     => rawurlencode( 'Wrrapd interview (Zoom)' ),
			'dates'    => $s->format( 'Ymd\THis\Z' ) . '/' . $e->format( 'Ymd\THis\Z' ),
			'details'  => rawurlencode( 'Join Zoom: ' . wrrapd_iv_zoom_url() ),
			'location' => rawurlencode( wrrapd_iv_zoom_url() ),
		),
		'https://calendar.google.com/calendar/render'
	);
}

/** iCalendar text; same UID per application so a reschedule updates the existing event. */
function wrrapd_iv_ics( $app, $key, $sequence ) {
	$start = wrrapd_iv_key_dt( $key );
	if ( ! $start ) {
		return '';
	}
	$utc  = new DateTimeZone( 'UTC' );
	$s    = $start->setTimezone( $utc );
	$e    = $s->modify( '+30 minutes' );
	$zoom = wrrapd_iv_zoom_url();
	$esc  = static function ( $text ) {
		return str_replace( array( '\\', ';', ',', "\n" ), array( '\\\\', '\;', '\,', '\n' ), (string) $text );
	};
	$lines = array(
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Wrrapd//Interview//EN',
		'METHOD:PUBLISH',
		'BEGIN:VEVENT',
		'UID:wrrapd-interview-' . $app['role'] . '-' . $app['id'] . '@wrrapd.com',
		'SEQUENCE:' . (int) $sequence,
		'DTSTAMP:' . gmdate( 'Ymd\THis\Z' ),
		'DTSTART:' . $s->format( 'Ymd\THis\Z' ),
		'DTEND:' . $e->format( 'Ymd\THis\Z' ),
		'SUMMARY:' . $esc( 'Wrrapd interview (Zoom)' ),
		'DESCRIPTION:' . $esc( 'Join Zoom: ' . $zoom ),
		'LOCATION:' . $esc( $zoom ),
		'URL:' . $zoom,
		'END:VEVENT',
		'END:VCALENDAR',
	);
	return implode( "\r\n", $lines ) . "\r\n";
}

/** HTML mail from admin@, BCC admin so a copy lands in the team inbox. */
function wrrapd_iv_mail( $to, $subject, $html, $attachments = array() ) {
	$from    = function_exists( 'wrrapd_wrapstars_from_email_address' ) ? wrrapd_wrapstars_from_email_address() : 'admin@wrrapd.com';
	$admin   = function_exists( 'wrrapd_wrapstars_admin_notify_email' ) ? wrrapd_wrapstars_admin_notify_email() : 'admin@wrrapd.com';
	$headers = array(
		'Content-Type: text/html; charset=UTF-8',
		'From: Wrrapd <' . $from . '>',
		'Reply-To: ' . $from,
	);
	if ( is_email( $admin ) && strtolower( $admin ) !== strtolower( (string) $to ) ) {
		$headers[] = 'Bcc: ' . $admin;
	}
	return wp_mail( $to, $subject, $html, $headers, $attachments );
}

function wrrapd_iv_email_html( $kicker, $body ) {
	$logo = function_exists( 'wrrapd_wrapstars_brand_logo_url' ) ? wrrapd_wrapstars_brand_logo_url() : '';
	return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>'
		. '<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,460;9..144,560;9..144,650&display=swap" rel="stylesheet"/></head>'
		. '<body style="margin:0;padding:0;background:#f3f1ec;">'
		. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f1ec;padding:24px 10px;"><tr><td align="center">'
		. '<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e1d8;">'
		. '<tr><td style="background:#0c0638;padding:16px 24px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>'
		. '<td style="font-family:Fraunces,Georgia,serif;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#f6b933;font-weight:650;">' . esc_html( $kicker ) . '</td>'
		. ( $logo !== '' ? '<td align="right"><img src="' . esc_url( $logo ) . '" width="110" alt="Wrrapd" style="display:block;width:110px;height:auto;border:0;"/></td>' : '' )
		. '</tr></table></td></tr>'
		. '<tr><td style="padding:24px 24px 8px;font-family:Fraunces,Georgia,\'Times New Roman\',serif;color:#0f172a;font-size:16px;line-height:1.55;font-weight:460;">' . $body . '</td></tr>'
		. '<tr><td style="padding:14px 24px 20px;font-family:Fraunces,Georgia,serif;font-size:12px;color:#94a3b8;border-top:1px solid #eef1f5;">&copy; Wrrapd Inc. &middot; Wrapping Happiness</td></tr>'
		. '</table></td></tr></table></body></html>';
}

function wrrapd_iv_email_button( $url, $label ) {
	return '<a href="' . esc_url( $url ) . '" style="display:inline-block;background:#f6b933;color:#0f0351;font-family:Fraunces,Georgia,serif;font-weight:650;font-size:16px;padding:12px 24px;border-radius:999px;text-decoration:none;">' . esc_html( $label ) . '</a>';
}

/** Seven-day grid of slot links (grey = not available when the email was sent). */
function wrrapd_iv_email_grid( $app ) {
	$entries = wrrapd_iv_entries();
	$now     = time();
	$chip    = 'display:inline-block;margin:0 4px 4px 0;width:50px;padding:7px 0;text-align:center;border-radius:6px;font-family:Fraunces,Georgia,serif;font-size:13px;font-weight:650;text-decoration:none;';
	$html    = '';
	foreach ( wrrapd_iv_window( wrrapd_iv_candidate_days() ) as $date => $keys ) {
		$day  = DateTimeImmutable::createFromFormat( '!Y-m-d', $date, wrrapd_iv_tz() );
		$rows = '';
		foreach ( wrrapd_iv_group_keys( $keys ) as $group => $gkeys ) {
			$chips = '';
			foreach ( $gkeys as $key ) {
				$label = wrrapd_iv_key_dt( $key )->format( 'g:i' );
				$state = wrrapd_iv_slot_state( $key, $entries, $now, $app );
				if ( $state === 'open' ) {
					$chips .= '<a href="' . esc_url( wrrapd_iv_page_url( $app['role'], $app['id'], $key ) ) . '" style="' . $chip . 'background:#f6b933;color:#0f0351;">' . esc_html( $label ) . '</a>';
				} elseif ( $state === 'mine' ) {
					$chips .= '<span style="' . $chip . 'background:#0c0638;color:#ffffff;">' . esc_html( $label ) . '</span>';
				} else {
					$chips .= '<span style="' . $chip . 'background:#eef0f3;color:#b3bac5;text-decoration:line-through;">' . esc_html( $label ) . '</span>';
				}
			}
			$rows .= '<div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#94a3b8;margin:2px 0 3px;">' . esc_html( $group ) . ' &middot; PM</div><div>' . $chips . '</div>';
		}
		$html .= '<tr><td style="padding:10px 0 6px;border-top:1px solid #eef1f5;">'
			. '<div style="font-size:15px;font-weight:560;color:#0f172a;margin:0 0 4px;">' . esc_html( $day->format( 'l, M j' ) ) . '</div>'
			. $rows . '</td></tr>';
	}
	return '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0 14px;">' . $html . '</table>';
}

/**
 * Scheduling email with the seven-day grid.
 *
 * @param string $context invite|resend|reschedule
 */
function wrrapd_iv_send_invite_email( $role, $app_id, $context = 'invite' ) {
	$app = wrrapd_iv_app( $role, $app_id );
	if ( ! $app || ! is_email( $app['email'] ) ) {
		return false;
	}
	$page = wrrapd_iv_page_url( $role, $app['id'] );
	if ( $context === 'reschedule' ) {
		$subject = 'Please pick a new time for your Wrrapd interview';
		$lead    = 'We need to move your Zoom interview. Please pick a new time that works for you:';
	} else {
		$subject = $app['label'] . ' application — pick your Zoom interview time';
		$lead    = 'Thank you for applying to become a ' . $app['label'] . '! We would love to meet you on a short Zoom interview (about 30 minutes). Pick a time that works for you:';
	}
	$hours = (int) wrrapd_iv_book_within_hours();
	$body  = '<p style="margin:0 0 14px;">Hi ' . esc_html( $app['name'] ) . ',</p>'
		. '<p style="margin:0 0 6px;">' . esc_html( $lead ) . '</p>'
		. wrrapd_iv_email_grid( $app )
		. '<p style="margin:0 0 18px;">' . wrrapd_iv_email_button( $page, 'See all times' ) . '</p>';
	if ( $context !== 'reschedule' ) {
		$body .= '<p style="margin:0 0 10px;">Please book within <strong>' . $hours . ' hours</strong>. After that, this scheduling window will close.</p>';
	}
	$body .= '<p style="margin:0 0 6px;font-size:13px;color:#64748b;">All times are Eastern Time (ET).'
		. ( $role === 'wrapstar' ? ' The interview may be recorded for our records.' : '' ) . '</p>'
		. '<p style="margin:18px 0 0;">Warmly,<br/><strong>Team Wrrapd</strong></p>';
	$sent = wrrapd_iv_mail( $app['email'], $subject, wrrapd_iv_email_html( 'Zoom interview', $body ) );
	if ( $sent && ( $context !== 'reschedule' || wrrapd_iv_get_meta( $role, $app['id'], 'interview_slot' ) === '' ) ) {
		wrrapd_iv_set_meta( $role, $app['id'], 'interview_email_at', gmdate( 'c' ) );
		wrrapd_iv_set_meta( $role, $app['id'], 'interview_unbooked_reminder_at', '' );
		wrrapd_iv_schedule_unbooked_check( $role, $app['id'] );
	}
	return $sent;
}

function wrrapd_iv_send_confirmation_email( $app, $key, $rescheduled ) {
	if ( ! is_email( $app['email'] ) ) {
		return false;
	}
	$when    = wrrapd_iv_label( $key );
	$zoom    = wrrapd_iv_zoom_url();
	$subject = ( $rescheduled ? 'Updated: your' : 'Your' ) . ' Wrrapd Zoom interview — ' . wrrapd_iv_label( $key, 'D, M j \a\t g:i A' );
	$body    = '<p style="margin:0 0 14px;">Hi ' . esc_html( $app['name'] ) . ',</p>'
		. '<p style="margin:0 0 14px;">You are all set! Your Zoom interview is on</p>'
		. '<p style="margin:0 0 18px;font-size:22px;font-weight:560;color:#0c0638;">' . esc_html( $when ) . '</p>'
		. '<p style="margin:0 0 18px;">' . wrrapd_iv_email_button( $zoom, 'Join Zoom' ) . '</p>'
		. '<p style="margin:0 0 10px;font-size:14px;color:#334155;">Zoom link: <a href="' . esc_url( $zoom ) . '" style="color:#0f0351;">' . esc_html( $zoom ) . '</a></p>'
		. '<p style="margin:0 0 10px;font-size:14px;"><a href="' . esc_url( wrrapd_iv_google_calendar_url( $key ) ) . '" style="color:#0f0351;">Add to Google Calendar</a> &middot; calendar file attached</p>'
		. '<p style="margin:0 0 10px;font-size:14px;color:#64748b;">Need a different time? <a href="' . esc_url( wrrapd_iv_page_url( $app['role'], $app['id'] ) ) . '" style="color:#0f0351;">Pick a new one</a>.</p>'
		. '<p style="margin:18px 0 0;">See you soon,<br/><strong>Team Wrrapd</strong></p>';

	$attachments = array();
	$dir         = trailingslashit( get_temp_dir() ) . 'wrrapd-iv-' . wp_generate_password( 12, false, false );
	$ics         = wrrapd_iv_ics( $app, $key, (int) wrrapd_iv_get_meta( $app['role'], $app['id'], 'interview_booking_count' ) );
	if ( $ics !== '' && wp_mkdir_p( $dir ) && file_put_contents( $dir . '/Wrrapd-interview.ics', $ics ) !== false ) {
		$attachments[] = $dir . '/Wrrapd-interview.ics';
	}
	$sent = wrrapd_iv_mail( $app['email'], $subject, wrrapd_iv_email_html( 'Interview confirmed', $body ), $attachments );
	foreach ( $attachments as $file ) {
		@unlink( $file );
	}
	if ( is_dir( $dir ) ) {
		@rmdir( $dir );
	}
	return $sent;
}

add_action( 'wrrapd_iv_reminder', 'wrrapd_iv_send_reminder', 10, 3 );

function wrrapd_iv_schedule_reminder( $role, $app_id, $key ) {
	$dt = wrrapd_iv_key_dt( $key );
	if ( ! $dt ) {
		return;
	}
	$at = $dt->getTimestamp() - 2 * HOUR_IN_SECONDS;
	if ( $at > time() + 5 * MINUTE_IN_SECONDS ) {
		wp_schedule_single_event( $at, 'wrrapd_iv_reminder', array( $role, (int) $app_id, $key ) );
	}
}

function wrrapd_iv_unschedule_reminder( $role, $app_id, $key ) {
	$args = array( $role, (int) $app_id, $key );
	$next = wp_next_scheduled( 'wrrapd_iv_reminder', $args );
	if ( $next ) {
		wp_unschedule_event( $next, 'wrrapd_iv_reminder', $args );
	}
}

function wrrapd_iv_send_reminder( $role, $app_id, $key ) {
	$app = wrrapd_iv_app( $role, $app_id );
	$dt  = wrrapd_iv_key_dt( $key );
	if ( ! $app || ! $dt || $app['slot'] !== $key || $app['status'] !== 'interview' || time() >= $dt->getTimestamp() ) {
		return;
	}
	$zoom = wrrapd_iv_zoom_url();
	$body = '<p style="margin:0 0 14px;">Hi ' . esc_html( $app['name'] ) . ',</p>'
		. '<p style="margin:0 0 14px;">A friendly reminder: your Wrrapd Zoom interview is today at <strong>' . esc_html( $dt->format( 'g:i A' ) ) . ' ET</strong>.</p>'
		. '<p style="margin:0 0 18px;">' . wrrapd_iv_email_button( $zoom, 'Join Zoom' ) . '</p>'
		. '<p style="margin:0 0 10px;font-size:14px;color:#334155;">Zoom link: <a href="' . esc_url( $zoom ) . '" style="color:#0f0351;">' . esc_html( $zoom ) . '</a></p>'
		. '<p style="margin:18px 0 0;">See you soon,<br/><strong>Team Wrrapd</strong></p>';
	wrrapd_iv_mail( $app['email'], 'Reminder: your Wrrapd interview today at ' . $dt->format( 'g:i A' ) . ' ET', wrrapd_iv_email_html( 'Interview today', $body ) );
}

function wrrapd_iv_unbooked_event_args( $role, $app_id ) {
	return array( $role, (int) $app_id );
}

function wrrapd_iv_schedule_unbooked_check( $role, $app_id ) {
	wrrapd_iv_unschedule_unbooked_check( $role, $app_id );
	$args = wrrapd_iv_unbooked_event_args( $role, $app_id );
	wp_schedule_single_event( time() + ( wrrapd_iv_reminder_after_hours() * HOUR_IN_SECONDS ), 'wrrapd_iv_unbooked_check', $args );
	wp_schedule_single_event( time() + ( wrrapd_iv_book_within_hours() * HOUR_IN_SECONDS ), 'wrrapd_iv_unbooked_close', $args );
}

function wrrapd_iv_unschedule_unbooked_check( $role, $app_id ) {
	$args = wrrapd_iv_unbooked_event_args( $role, $app_id );
	foreach ( array( 'wrrapd_iv_unbooked_check', 'wrrapd_iv_unbooked_close' ) as $hook ) {
		$next = wp_next_scheduled( $hook, $args );
		if ( $next ) {
			wp_unschedule_event( $next, $hook, $args );
		}
	}
}

function wrrapd_iv_invited_ts( $app ) {
	foreach ( array( 'interview_email_at', 'interview_resent_at', 'interview_at' ) as $key ) {
		$raw = isset( $app[ $key ] ) ? (string) $app[ $key ] : '';
		if ( $raw === '' ) {
			continue;
		}
		$ts = strtotime( $raw );
		if ( $ts ) {
			return $ts;
		}
	}
	return 0;
}

function wrrapd_iv_send_unbooked_reminder( $role, $app_id ) {
	$app = wrrapd_iv_app( $role, $app_id );
	if ( ! $app || $app['status'] !== 'interview' || $app['slot'] !== '' ) {
		return false;
	}
	if ( wrrapd_iv_get_meta( $role, $app_id, 'interview_unbooked_reminder_at' ) !== '' ) {
		return false;
	}
	$invited = wrrapd_iv_invited_ts( $app );
	$due     = $invited > 0 ? $invited + ( wrrapd_iv_reminder_after_hours() * HOUR_IN_SECONDS ) : 0;
	if ( $due > 0 && time() < $due ) {
		return false;
	}
	if ( wrrapd_iv_window_closed( $role, $app ) ) {
		return false;
	}
	$page    = wrrapd_iv_page_url( $role, $app_id );
	$decline = wrrapd_iv_decline_url( $role, $app_id );
	$body    = '<p style="margin:0 0 14px;">Hi ' . esc_html( $app['name'] ) . ',</p>'
		. '<p style="margin:0 0 14px;">Just a polite reminder: the scheduling window is only open for <strong>24 more hours</strong>. Please pick a time if you would still like to interview.</p>'
		. '<p style="margin:0 0 18px;">' . wrrapd_iv_email_button( $page, 'Book your interview' ) . '</p>'
		. '<p style="margin:0 0 18px;">If you are no longer interested, you can <a href="' . esc_url( $decline ) . '" style="color:#0f0351;">decline here</a>.</p>'
		. '<p style="margin:18px 0 0;">Warmly,<br/><strong>Team Wrrapd</strong></p>';
	$ok = wrrapd_iv_mail( $app['email'], 'Reminder: 24 hours left to book your Wrrapd interview', wrrapd_iv_email_html( '24 hours left', $body ) );
	if ( $ok ) {
		wrrapd_iv_set_meta( $role, $app_id, 'interview_unbooked_reminder_at', gmdate( 'c' ) );
	}
	return $ok;
}

function wrrapd_iv_unbooked_sweep() {
	foreach ( wrrapd_iv_roles() as $role => $r ) {
		if ( ! defined( $r['cpt'] ) ) {
			continue;
		}
		$rows = get_posts( array(
			'post_type'      => constant( $r['cpt'] ),
			'post_status'    => 'publish',
			'posts_per_page' => 200,
			'fields'         => 'ids',
		) );
		foreach ( $rows as $app_id ) {
			$app = wrrapd_iv_app( $role, $app_id );
			if ( ! $app || $app['status'] !== 'interview' || $app['slot'] !== '' ) {
				continue;
			}
			$invited = wrrapd_iv_invited_ts( $app );
			if ( $invited < 1 ) {
				continue;
			}
			if ( wrrapd_iv_window_closed( $role, $app ) ) {
				wrrapd_iv_mark_abandoned( $role, $app_id );
				continue;
			}
			if ( time() < $invited + ( wrrapd_iv_reminder_after_hours() * HOUR_IN_SECONDS ) ) {
				continue;
			}
			wrrapd_iv_send_unbooked_reminder( $role, $app_id );
		}
	}
}

function wrrapd_iv_window_closed( $role, $app ) {
	$invited = wrrapd_iv_invited_ts( $app );
	if ( $invited < 1 ) {
		return false;
	}
	$close = $invited + ( wrrapd_iv_book_within_hours() * HOUR_IN_SECONDS );
	$reminded = wrrapd_iv_get_meta( $role, (int) $app['id'], 'interview_unbooked_reminder_at' );
	$reminded_ts = $reminded !== '' ? strtotime( $reminded ) : 0;
	// People who already got the earlier 72-hour reminder keep 24 hours from that email.
	if ( $reminded_ts && $reminded_ts >= $close ) {
		$close = $reminded_ts + ( 24 * HOUR_IN_SECONDS );
	}
	return time() >= $close;
}

function wrrapd_iv_apply_url_for_role( $role ) {
	if ( $role === 'driver' && function_exists( 'wrrapd_drivers_apply_url' ) ) {
		return wrrapd_drivers_apply_url( '/drive/driver-apply/' );
	}
	if ( $role === 'wraprider' && function_exists( 'wrrapd_wrapriders_apply_url' ) ) {
		return wrrapd_wrapriders_apply_url( '/wraprider/apply/' );
	}
	return function_exists( 'wrrapd_wrapstars_apply_url' ) ? wrrapd_wrapstars_apply_url( '/apply/' ) : 'https://apply.wrrapd.com/apply/';
}

function wrrapd_iv_mark_abandoned( $role, $app_id ) {
	$app = wrrapd_iv_app( $role, $app_id );
	if ( ! $app ) {
		return false;
	}
	if ( $app['status'] === 'abandoned' ) {
		return true;
	}
	if ( $app['status'] !== 'interview' || $app['slot'] !== '' ) {
		return false;
	}
	wrrapd_iv_release_for_app( $role, $app_id );
	wrrapd_iv_set_meta( $role, $app_id, 'status', 'abandoned' );
	wrrapd_iv_set_meta( $role, $app_id, 'abandoned_at', gmdate( 'c' ) );
	return true;
}

function wrrapd_iv_close_unbooked( $role, $app_id ) {
	$app = wrrapd_iv_app( $role, $app_id );
	if ( ! $app || $app['status'] !== 'interview' || $app['slot'] !== '' ) {
		return;
	}
	if ( wrrapd_iv_window_closed( $role, $app ) ) {
		wrrapd_iv_mark_abandoned( $role, $app_id );
	}
}

function wrrapd_iv_maybe_sweep_unbooked() {
	if ( wp_doing_ajax() ) {
		return;
	}
	$last = (int) get_option( 'wrrapd_iv_unbooked_sweep_at', 0 );
	if ( $last > 0 && ( time() - $last ) < HOUR_IN_SECONDS ) {
		return;
	}
	update_option( 'wrrapd_iv_unbooked_sweep_at', time(), false );
	wrrapd_iv_unbooked_sweep();
}

function wrrapd_iv_decline_interest( $role, $app_id ) {
	$app = wrrapd_iv_app( $role, $app_id );
	if ( ! $app ) {
		return array( 'ok' => false, 'error' => 'This link is no longer valid.' );
	}
	if ( $app['status'] === 'declined' ) {
		return array( 'ok' => true );
	}
	if ( $app['status'] !== 'interview' ) {
		return array( 'ok' => false, 'error' => 'This application is no longer waiting for an interview.' );
	}
	wrrapd_iv_release_for_app( $role, $app_id );
	wrrapd_iv_set_meta( $role, $app_id, 'status', 'declined' );
	wrrapd_iv_set_meta( $role, $app_id, 'declined_at', gmdate( 'c' ) );
	wrrapd_iv_set_meta( $role, $app_id, 'decline_note', 'Declined interview interest' );

	$roles = wrrapd_iv_roles();
	$prefix = $roles[ $role ]['prefix'];
	$user_id = (int) wrrapd_iv_get_meta( $role, $app_id, 'user_id' );
	if ( $user_id && get_userdata( $user_id ) ) {
		$set_role = $prefix . '_set_user_role';
		$declined_role = $role === 'driver' ? 'driver_declined' : $role . '_declined';
		if ( function_exists( $set_role ) ) {
			call_user_func( $set_role, $user_id, $declined_role );
		}
		if ( $role === 'wrapstar' && function_exists( 'wrrapd_wrapstars_set_must_change_password' ) ) {
			wrrapd_wrapstars_set_must_change_password( $user_id, $app_id, false );
		}
		wp_set_password( wp_generate_password( 32, true, true ), $user_id );
	}

	if ( is_email( $app['email'] ) ) {
		$thanks = '<p style="margin:0 0 14px;">Hi ' . esc_html( $app['name'] ) . ',</p>'
			. '<p style="margin:0 0 14px;">Thank you for letting us know. We have closed this application.</p>'
			. '<p style="margin:18px 0 0;">Warmly,<br/><strong>Team Wrrapd</strong></p>';
		wrrapd_iv_mail( $app['email'], 'Your Wrrapd application is closed', wrrapd_iv_email_html( 'Application closed', $thanks ) );
	}
	return array( 'ok' => true );
}

add_action( 'wrrapd_iv_unbooked_check', 'wrrapd_iv_send_unbooked_reminder', 10, 2 );
add_action( 'wrrapd_iv_unbooked_close', 'wrrapd_iv_close_unbooked', 10, 2 );
add_action( 'wrrapd_iv_unbooked_hourly', 'wrrapd_iv_unbooked_sweep' );
add_action( 'init', 'wrrapd_iv_maybe_sweep_unbooked', 20 );
add_action( 'init', 'wrrapd_iv_schedule_hourly_sweep', 21 );

function wrrapd_iv_schedule_hourly_sweep() {
	if ( ! wp_next_scheduled( 'wrrapd_iv_unbooked_hourly' ) ) {
		wp_schedule_event( time() + HOUR_IN_SECONDS, 'hourly', 'wrrapd_iv_unbooked_hourly' );
	}
}

/** Free a booked slot only when it belongs to this application. */
function wrrapd_iv_release_if_owner( $key, $role, $app_id ) {
	$e = wrrapd_iv_get_entry( $key );
	if ( $e && ( $e['type'] ?? '' ) === 'booking' && ( $e['role'] ?? '' ) === $role && (int) ( $e['app_id'] ?? 0 ) === (int) $app_id ) {
		wrrapd_iv_release( $key );
	}
}

/** Called on reject / reset / admin cancel: frees the slot and clears the booking on the application. */
function wrrapd_iv_release_for_app( $role, $app_id ) {
	wrrapd_iv_unschedule_unbooked_check( $role, $app_id );
	$slot = wrrapd_iv_get_meta( $role, $app_id, 'interview_slot' );
	if ( $slot === '' ) {
		return;
	}
	wrrapd_iv_release_if_owner( $slot, $role, $app_id );
	wrrapd_iv_unschedule_reminder( $role, $app_id, $slot );
	wrrapd_iv_set_meta( $role, $app_id, 'interview_slot', '' );
	wrrapd_iv_set_meta( $role, $app_id, 'interview_slot_at', '' );
}

/**
 * Candidate books (or moves) their interview.
 *
 * @return array{ok:bool,error?:string,rescheduled?:bool}
 */
function wrrapd_iv_book( $role, $app_id, $key ) {
	$app = wrrapd_iv_app( $role, $app_id );
	if ( ! $app ) {
		return array( 'ok' => false, 'error' => 'This scheduling link is no longer valid.' );
	}
	if ( $app['status'] === 'abandoned' || ( $app['status'] === 'interview' && $app['slot'] === '' && wrrapd_iv_window_closed( $role, $app ) ) ) {
		wrrapd_iv_mark_abandoned( $role, $app_id );
		return array( 'ok' => false, 'error' => 'This scheduling window has closed. Please apply again if you would still like to join.' );
	}
	if ( $app['status'] !== 'interview' ) {
		return array( 'ok' => false, 'error' => 'Scheduling is closed for this application.' );
	}
	if ( ! wrrapd_iv_key_ok( $key ) ) {
		return array( 'ok' => false, 'error' => 'Please pick a time.' );
	}
	if ( $key === $app['slot'] ) {
		return array( 'ok' => true, 'rescheduled' => false );
	}
	$allowed = array();
	foreach ( wrrapd_iv_window( wrrapd_iv_candidate_days() ) as $keys ) {
		$allowed = array_merge( $allowed, $keys );
	}
	$dt = wrrapd_iv_key_dt( $key );
	if ( ! in_array( $key, $allowed, true ) || ! $dt ) {
		return array( 'ok' => false, 'error' => 'Please pick one of the times shown.' );
	}
	if ( $dt->getTimestamp() < time() + wrrapd_iv_lead_minutes() * MINUTE_IN_SECONDS ) {
		return array( 'ok' => false, 'error' => 'That time is too soon. Please pick a later time.' );
	}
	$claimed = wrrapd_iv_claim(
		$key,
		array(
			'type'   => 'booking',
			'role'   => $role,
			'app_id' => (int) $app['id'],
			'name'   => $app['full_name'] !== '' ? $app['full_name'] : $app['name'],
			'email'  => $app['email'],
			'at'     => gmdate( 'c' ),
		)
	);
	if ( ! $claimed ) {
		return array( 'ok' => false, 'error' => 'Sorry, that time was just taken. Please pick another.' );
	}
	$old = $app['slot'];
	if ( $old !== '' ) {
		wrrapd_iv_release_if_owner( $old, $role, $app['id'] );
		wrrapd_iv_unschedule_reminder( $role, $app['id'], $old );
	}
	wrrapd_iv_set_meta( $role, $app['id'], 'interview_slot', $key );
	wrrapd_iv_set_meta( $role, $app['id'], 'interview_slot_at', $dt->format( 'c' ) );
	wrrapd_iv_set_meta( $role, $app['id'], 'interview_booked_at', gmdate( 'c' ) );
	wrrapd_iv_set_meta( $role, $app['id'], 'interview_booking_count', (string) ( (int) wrrapd_iv_get_meta( $role, $app['id'], 'interview_booking_count' ) + 1 ) );
	wrrapd_iv_schedule_reminder( $role, $app['id'], $key );
	wrrapd_iv_unschedule_unbooked_check( $role, $app['id'] );
	wrrapd_iv_send_confirmation_email( $app, $key, $old !== '' );
	return array( 'ok' => true, 'rescheduled' => $old !== '' );
}

// --- Ops routes (Command Center → Applications → Interview calendar) ---

add_action( 'rest_api_init', 'wrrapd_iv_register_rest_routes' );

function wrrapd_iv_register_rest_routes() {
	register_rest_route(
		'wrrapd/v1',
		'/interview-calendar',
		array(
			array(
				'methods'             => 'GET',
				'callback'            => 'wrrapd_iv_rest_get',
				'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
			),
			array(
				'methods'             => 'POST',
				'callback'            => 'wrrapd_iv_rest_post',
				'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
			),
		)
	);
}

function wrrapd_iv_rest_get( $request ) {
	$days    = max( 1, min( 21, (int) ( $request->get_param( 'days' ) ?: 7 ) ) );
	$offset  = max( -7, min( 56, (int) $request->get_param( 'offset' ) ) );
	$entries = wrrapd_iv_entries();
	$now     = time();
	$out     = array();
	foreach ( wrrapd_iv_window( $days, $offset ) as $date => $keys ) {
		$day   = DateTimeImmutable::createFromFormat( '!Y-m-d', $date, wrrapd_iv_tz() );
		$slots = array();
		foreach ( $keys as $key ) {
			$dt    = wrrapd_iv_key_dt( $key );
			$state = wrrapd_iv_slot_state( $key, $entries, $now );
			$row   = array(
				'key'   => $key,
				'start' => $dt->format( 'c' ),
				'label' => $dt->format( 'g:i A' ),
				'state' => $state,
			);
			if ( $state === 'booked' ) {
				$e              = $entries[ $key ];
				$row['booking'] = array(
					'role'     => (string) ( $e['role'] ?? '' ),
					'appId'    => (int) ( $e['app_id'] ?? 0 ),
					'name'     => (string) ( $e['name'] ?? '' ),
					'email'    => (string) ( $e['email'] ?? '' ),
					'bookedAt' => (string) ( $e['at'] ?? '' ),
				);
			} elseif ( $state === 'blocked' ) {
				$row['note'] = (string) ( $entries[ $key ]['note'] ?? '' );
			}
			$slots[] = $row;
		}
		$out[] = array(
			'date'  => $date,
			'label' => $day->format( 'D, M j' ),
			'slots' => $slots,
		);
	}
	$upcoming = array();
	foreach ( $entries as $key => $e ) {
		$dt = wrrapd_iv_key_dt( $key );
		if ( ( $e['type'] ?? '' ) !== 'booking' || ! $dt || $dt->getTimestamp() < $now - HOUR_IN_SECONDS ) {
			continue;
		}
		$upcoming[] = array(
			'key'   => $key,
			'start' => $dt->format( 'c' ),
			'role'  => (string) ( $e['role'] ?? '' ),
			'appId' => (int) ( $e['app_id'] ?? 0 ),
			'name'  => (string) ( $e['name'] ?? '' ),
			'email' => (string) ( $e['email'] ?? '' ),
		);
	}
	usort(
		$upcoming,
		static function ( $a, $b ) {
			return strcmp( $a['key'], $b['key'] );
		}
	);
	return new WP_REST_Response(
		array(
			'ok'            => true,
			'timezone'      => 'America/New_York',
			'zoomUrl'       => wrrapd_iv_zoom_url(),
			'leadMinutes'   => wrrapd_iv_lead_minutes(),
			'candidateDays' => wrrapd_iv_candidate_days(),
			'days'          => $out,
			'upcoming'      => $upcoming,
		),
		200
	);
}

function wrrapd_iv_rest_post( $request ) {
	$body   = $request->get_json_params();
	$body   = is_array( $body ) ? $body : array();
	$action = sanitize_key( (string) ( $body['action'] ?? '' ) );
	$key    = preg_replace( '/\D/', '', (string) ( $body['key'] ?? '' ) );
	$date   = (string) ( $body['date'] ?? '' );
	$note   = sanitize_text_field( (string) ( $body['note'] ?? '' ) );
	$fail   = static function ( $msg ) {
		return new WP_Error( 'interview_calendar', $msg, array( 'status' => 400 ) );
	};
	$block  = array(
		'type' => 'block',
		'note' => $note,
		'at'   => gmdate( 'c' ),
	);

	if ( in_array( $action, array( 'block', 'unblock', 'cancel' ), true ) && ! wrrapd_iv_key_dt( $key ) ) {
		return $fail( 'Unknown time slot.' );
	}
	if ( in_array( $action, array( 'block_day', 'unblock_day' ), true ) && ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
		return $fail( 'Unknown day.' );
	}

	if ( $action === 'block' ) {
		if ( ! wrrapd_iv_claim( $key, $block ) ) {
			return $fail( 'That slot is already booked or blocked.' );
		}
	} elseif ( $action === 'unblock' ) {
		$e = wrrapd_iv_get_entry( $key );
		if ( ! $e || ( $e['type'] ?? '' ) !== 'block' ) {
			return $fail( 'That slot is not blocked.' );
		}
		wrrapd_iv_release( $key );
	} elseif ( $action === 'block_day' ) {
		foreach ( wrrapd_iv_day_keys( $date ) as $k ) {
			wrrapd_iv_claim( $k, $block );
		}
	} elseif ( $action === 'unblock_day' ) {
		foreach ( wrrapd_iv_day_keys( $date ) as $k ) {
			$e = wrrapd_iv_get_entry( $k );
			if ( $e && ( $e['type'] ?? '' ) === 'block' ) {
				wrrapd_iv_release( $k );
			}
		}
	} elseif ( $action === 'cancel' ) {
		$e = wrrapd_iv_get_entry( $key );
		if ( ! $e || ( $e['type'] ?? '' ) !== 'booking' ) {
			return $fail( 'No booking in that slot.' );
		}
		$role   = (string) ( $e['role'] ?? '' );
		$app_id = (int) ( $e['app_id'] ?? 0 );
		wrrapd_iv_release( $key );
		if ( wrrapd_iv_app( $role, $app_id ) ) {
			wrrapd_iv_release_for_app( $role, $app_id );
			wrrapd_iv_set_meta( $role, $app_id, 'interview_cancelled_at', gmdate( 'c' ) );
			if ( ! empty( $body['notify'] ) ) {
				wrrapd_iv_send_invite_email( $role, $app_id, 'reschedule' );
			}
		}
	} else {
		return $fail( 'Unknown action.' );
	}
	return new WP_REST_Response( array( 'ok' => true ), 200 );
}

// --- Candidate booking page ---

add_action( 'template_redirect', 'wrrapd_iv_maybe_render_page', 0 );

function wrrapd_iv_maybe_render_page() {
	if ( is_admin() || ! function_exists( 'wrrapd_wrapstars_is_portal_host' ) || ! wrrapd_wrapstars_is_portal_host() ) {
		return;
	}
	$path = '/' . trim( (string) wp_parse_url( isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '/', PHP_URL_PATH ), '/' );
	if ( $path !== '/interview' ) {
		return;
	}
	if ( ! defined( 'DONOTCACHEPAGE' ) ) {
		define( 'DONOTCACHEPAGE', true );
	}
	nocache_headers();
	status_header( 200 );

	$role  = isset( $_REQUEST['r'] ) ? sanitize_key( wp_unslash( $_REQUEST['r'] ) ) : '';
	$id    = isset( $_REQUEST['a'] ) ? absint( $_REQUEST['a'] ) : 0;
	$token = isset( $_REQUEST['t'] ) ? sanitize_text_field( wp_unslash( $_REQUEST['t'] ) ) : '';
	$app   = ( $role !== '' && $id > 0 && hash_equals( wrrapd_iv_token( $role, $id ), $token ) ) ? wrrapd_iv_app( $role, $id ) : null;
	$error = '';

	if ( $app && $app['status'] === 'interview' && $app['slot'] === '' && wrrapd_iv_window_closed( $role, $app ) ) {
		wrrapd_iv_mark_abandoned( $role, $id );
		$app = wrrapd_iv_app( $role, $id );
	}

	if ( $app && isset( $_SERVER['REQUEST_METHOD'] ) && $_SERVER['REQUEST_METHOD'] === 'POST' ) {
		if ( ! empty( $_POST['decline_interest'] ) ) {
			$result = wrrapd_iv_decline_interest( $role, $id );
			if ( ! empty( $result['ok'] ) ) {
				wp_redirect( add_query_arg( 'declined', '1', wrrapd_iv_page_url( $role, $id ) ), 303 );
				exit;
			}
			$error = (string) ( $result['error'] ?? 'Something went wrong. Please try again.' );
			$app   = wrrapd_iv_app( $role, $id );
		} else {
			$key    = preg_replace( '/\D/', '', isset( $_POST['slot'] ) ? (string) wp_unslash( $_POST['slot'] ) : '' );
			$result = wrrapd_iv_book( $role, $id, $key );
			if ( ! empty( $result['ok'] ) ) {
				wp_redirect( add_query_arg( 'booked', '1', wrrapd_iv_page_url( $role, $id ) ), 303 );
				exit;
			}
			$error = (string) ( $result['error'] ?? 'Something went wrong. Please try again.' );
			$app   = wrrapd_iv_app( $role, $id );
		}
	}

	$preselect = isset( $_GET['slot'] ) ? preg_replace( '/\D/', '', (string) wp_unslash( $_GET['slot'] ) ) : '';
	wrrapd_iv_render_page( $app, $error, ! empty( $_GET['booked'] ), $preselect, ! empty( $_GET['decline'] ), ! empty( $_GET['declined'] ) );
	exit;
}

function wrrapd_iv_render_page( $app, $error, $just_booked, $preselect, $decline_ask = false, $just_declined = false ) {
	$logo = function_exists( 'wrrapd_wrapstars_brand_logo_url' ) ? wrrapd_wrapstars_brand_logo_url() : '';
	$zoom = wrrapd_iv_zoom_url();
	header( 'Content-Type: text/html; charset=utf-8' );
	?>
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="robots" content="noindex,nofollow" />
<title>Schedule your interview | Wrrapd</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,460;0,9..144,560;0,9..144,650&display=swap" rel="stylesheet" />
<style>
*{box-sizing:border-box}
body{margin:0;background:#f3f1ec;color:#0f172a;font-family:Fraunces,Georgia,"Times New Roman",serif;font-optical-sizing:auto;font-weight:460;line-height:1.5}
.iv-top{background:#0c0638;padding:14px 20px;display:flex;align-items:center;justify-content:space-between}
.iv-top img{height:44px;width:auto;display:block}
.iv-top span{color:#f6b933;font-weight:650;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
.iv-wrap{max-width:760px;margin:0 auto;padding:24px 16px 48px}
.iv-card{background:#fff;border:1px solid #e5e1d8;border-radius:16px;padding:24px 20px;box-shadow:0 10px 30px rgba(15,23,42,.06)}
h1{font-weight:560;font-size:28px;line-height:1.2;margin:0 0 6px;color:#0c0638}
.iv-sub{margin:0 0 18px;color:#475569}
.iv-note{border-radius:12px;padding:14px 16px;margin:0 0 18px}
.iv-ok{background:#ecfdf3;border:1px solid #a7f3d0}
.iv-info{background:#f6f4ff;border:1px solid #ddd6fe}
.iv-err{background:#fef2f2;border:1px solid #fecaca;color:#991b1b}
.iv-when{font-size:21px;font-weight:560;color:#0c0638;margin:2px 0 10px}
.iv-btn{display:inline-block;background:#f6b933;color:#0f0351;font-family:inherit;font-weight:650;font-size:16px;padding:12px 24px;border-radius:999px;border:0;text-decoration:none;cursor:pointer}
.iv-btn[disabled]{opacity:.45;cursor:not-allowed}
.iv-link{color:#0f0351;font-weight:650}
.iv-day{border-top:1px solid #eef1f5;padding:14px 0 6px}
.iv-day h2{font-size:17px;font-weight:560;margin:0 0 8px}
.iv-group{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;margin:2px 0 6px}
.iv-slots{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}
.iv-slot input{position:absolute;opacity:0;pointer-events:none}
.iv-slot span{display:inline-block;min-width:84px;text-align:center;padding:9px 10px;border-radius:10px;border:1.5px solid #e2d6b4;background:#fffaf0;color:#0f0351;font-weight:650;font-size:15px;cursor:pointer}
.iv-slot input:checked+span{background:#f6b933;border-color:#f6b933;box-shadow:0 0 0 3px rgba(246,185,51,.35)}
.iv-slot input:focus-visible+span{outline:2px solid #0c0638;outline-offset:2px}
.iv-slot input:disabled+span{background:#eef0f3;border-color:#eef0f3;color:#b3bac5;text-decoration:line-through;cursor:not-allowed}
.iv-slot.mine span{background:#0c0638;border-color:#0c0638;color:#fff;text-decoration:none}
.iv-foot{position:sticky;bottom:0;background:#fff;padding:14px 0 4px;border-top:1px solid #eef1f5;margin-top:8px}
.iv-local{font-size:14px;color:#475569;margin:0 0 10px;min-height:1em}
.iv-small{font-size:13px;color:#64748b}
</style>
</head>
<body>
<div class="iv-top">
	<?php if ( $logo !== '' ) : ?><img src="<?php echo esc_url( $logo ); ?>" alt="Wrrapd" /><?php endif; ?>
	<span>Zoom interview</span>
</div>
<div class="iv-wrap"><div class="iv-card">
	<?php
	if ( ! $app ) {
		echo '<h1>Schedule your interview</h1><p class="iv-sub">This scheduling link is not valid anymore. Please reply to our email and we will send you a fresh one.</p>';
	} elseif ( $just_declined || $app['status'] === 'declined' ) {
		echo '<h1>Thank you</h1>';
		echo '<p class="iv-sub">We have closed this application. You can apply again later if you change your mind.</p>';
	} elseif ( $app['status'] === 'abandoned' ) {
		$apply = wrrapd_iv_apply_url_for_role( $app['role'] );
		echo '<h1>This window has closed</h1>';
		echo '<p class="iv-sub">The scheduling window for this interview has closed. Please apply again if you would still like to join.</p>';
		echo '<p style="margin:0;"><a class="iv-btn" href="' . esc_url( $apply ) . '">Apply again</a></p>';
	} elseif ( $app['status'] !== 'interview' ) {
		echo '<h1>Schedule your interview</h1>';
		if ( in_array( $app['status'], array( 'approved', 'active' ), true ) ) {
			echo '<p class="iv-sub">You are all set. There is nothing to schedule right now.</p>';
		} else {
			echo '<p class="iv-sub">Scheduling is closed for this application. Please reply to our email if you have any questions.</p>';
		}
	} elseif ( $decline_ask && $app['slot'] === '' ) {
		echo '<h1>No longer interested?</h1>';
		echo '<p class="iv-sub">If you decline, we will close this application.</p>';
		if ( $error !== '' ) {
			echo '<div class="iv-note iv-err">' . esc_html( $error ) . '</div>';
		}
		echo '<form method="post" action="' . esc_url( wrrapd_iv_decline_url( $app['role'], $app['id'] ) ) . '">';
		echo '<input type="hidden" name="decline_interest" value="1" />';
		echo '<p style="margin:0 0 16px;"><button type="submit" class="iv-btn">Yes, I am no longer interested</button></p>';
		echo '<p class="iv-small" style="margin:0;"><a class="iv-link" href="' . esc_url( wrrapd_iv_page_url( $app['role'], $app['id'] ) ) . '">Back to booking</a></p>';
		echo '</form>';
	} else {
		$slot     = $app['slot'];
		$slot_dt  = wrrapd_iv_key_dt( $slot );
		$locked   = $slot_dt && $slot_dt->getTimestamp() < time() + wrrapd_iv_lead_minutes() * MINUTE_IN_SECONDS;
		$entries  = wrrapd_iv_entries();
		$now      = time();
		echo '<h1>Hi ' . esc_html( $app['name'] ) . ', pick your interview time</h1>';
		echo '<p class="iv-sub">A short Zoom interview, about 30 minutes. All times are Eastern Time (ET).</p>';
		if ( $slot === '' ) {
			echo '<p class="iv-sub">Please book within 72 hours. After that, this scheduling window will close.</p>';
		}
		if ( $slot_dt ) {
			echo '<div class="iv-note ' . ( $just_booked ? 'iv-ok' : 'iv-info' ) . '">';
			echo $just_booked ? '<strong>You are scheduled!</strong> We emailed you the details.' : 'Your interview is scheduled for';
			echo '<p class="iv-when">' . esc_html( wrrapd_iv_label( $slot ) ) . '</p>';
			echo '<p style="margin:0 0 10px;"><a class="iv-btn" href="' . esc_url( $zoom ) . '" target="_blank" rel="noopener">Join Zoom</a></p>';
			echo '<p class="iv-small" style="margin:0;">Zoom link: <a class="iv-link" href="' . esc_url( $zoom ) . '" target="_blank" rel="noopener">' . esc_html( $zoom ) . '</a><br/>';
			echo '<a class="iv-link" href="' . esc_url( wrrapd_iv_google_calendar_url( $slot ) ) . '" target="_blank" rel="noopener">Add to Google Calendar</a></p>';
			echo '</div>';
		}
		if ( $error !== '' ) {
			echo '<div class="iv-note iv-err">' . esc_html( $error ) . '</div>';
		}
		if ( $locked ) {
			echo '<p class="iv-sub">Your interview is coming up soon. If you need to change it, please reply to our email.</p>';
		} else {
			if ( $slot_dt ) {
				echo '<p class="iv-sub"><strong>Need a different time?</strong> Pick a new one below.</p>';
			}
			$action = wrrapd_iv_page_url( $app['role'], $app['id'] );
			echo '<form method="post" action="' . esc_url( $action ) . '" id="iv-form">';
			$any_open = false;
			foreach ( wrrapd_iv_window( wrrapd_iv_candidate_days() ) as $date => $keys ) {
				$day = DateTimeImmutable::createFromFormat( '!Y-m-d', $date, wrrapd_iv_tz() );
				echo '<div class="iv-day"><h2>' . esc_html( $day->format( 'l, F j' ) ) . '</h2>';
				foreach ( wrrapd_iv_group_keys( $keys ) as $group => $gkeys ) {
					echo '<div class="iv-group">' . esc_html( $group ) . '</div><div class="iv-slots">';
					foreach ( $gkeys as $key ) {
						$dt    = wrrapd_iv_key_dt( $key );
						$state = wrrapd_iv_slot_state( $key, $entries, $now, $app );
						$open  = $state === 'open';
						$any_open = $any_open || $open;
						echo '<label class="iv-slot' . ( $state === 'mine' ? ' mine' : '' ) . '"' . ( $state === 'mine' ? ' title="Your current time"' : '' ) . '>';
						echo '<input type="radio" name="slot" required value="' . esc_attr( $key ) . '" data-start="' . esc_attr( $dt->format( 'c' ) ) . '"'
							. ( $open ? '' : ' disabled' ) . ( $open && $key === $preselect ? ' checked' : '' ) . ' />';
						echo '<span>' . esc_html( $dt->format( 'g:i A' ) ) . '</span></label>';
					}
					echo '</div>';
				}
				echo '</div>';
			}
			if ( ! $any_open ) {
				echo '<p class="iv-note iv-info">All times this week are taken. Please reply to our email and we will find a time with you.</p>';
			}
			echo '<div class="iv-foot"><p class="iv-local" id="iv-local"></p>';
			echo '<button type="submit" class="iv-btn" id="iv-submit">Schedule my interview</button></div>';
			echo '</form>';
			if ( $slot === '' ) {
				echo '<p class="iv-small" style="margin:16px 0 0;"><a class="iv-link" href="' . esc_url( wrrapd_iv_decline_url( $app['role'], $app['id'] ) ) . '">I am no longer interested</a></p>';
			}
		}
	}
	?>
</div></div>
<script>
(function(){
	var form=document.getElementById('iv-form');if(!form)return;
	var btn=document.getElementById('iv-submit'),hint=document.getElementById('iv-local'),tz='';
	try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch(e){}
	function update(){
		var c=form.querySelector('input[name=slot]:checked');
		btn.disabled=!c;hint.textContent='';
		if(c&&tz&&tz!=='America/New_York'){
			var d=new Date(c.getAttribute('data-start'));
			hint.textContent='That is '+d.toLocaleString([], {weekday:'long',hour:'numeric',minute:'2-digit'})+' your time.';
		}
	}
	form.addEventListener('change',update);
	form.addEventListener('submit',function(){btn.disabled=true;btn.textContent='Scheduling\u2026';});
	update();
	var pre=form.querySelector('input[name=slot]:checked');if(pre&&pre.scrollIntoView)pre.closest('.iv-day').scrollIntoView({block:'center'});
})();
</script>
</body>
</html>
	<?php
}
