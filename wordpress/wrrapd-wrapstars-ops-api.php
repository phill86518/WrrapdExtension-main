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
		$body  = "Hi {$name},\n\n";
		$body .= "Thank you for applying to become a WrapStar!\n\n";
		$body .= "We'd like to schedule a brief Zoom conversation as the next step in your application. ";
		$body .= "The session may be recorded for our records. We will reach out by email and/or text message to find a time that works for you.\n\n";
		$body .= "— WrapStars Team\n";
		wrrapd_wrapstars_send_email(
			$email,
			'WrapStar application — next step: Zoom interview',
			$body,
			false,
			wrrapd_wrapstars_admin_notify_email()
		);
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
		'state'                      => wrrapd_wrapstars_get_meta( $id, 'state' ),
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
		'interviewSkipped'           => wrrapd_wrapstars_get_meta( $id, 'interview_skipped' ) === '1',
		'interviewSkippedAt'         => wrrapd_wrapstars_get_meta( $id, 'interview_skipped_at' ),
		'rejectedAt'                 => wrrapd_wrapstars_get_meta( $id, 'rejected_at' ),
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
			'methods'             => 'GET',
			'callback'            => 'wrrapd_wrapstars_ops_get_application',
			'permission_callback' => 'wrrapd_wrapstars_ops_api_permission',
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
function wrrapd_wrapstars_ops_list_applications( $request ) {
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
