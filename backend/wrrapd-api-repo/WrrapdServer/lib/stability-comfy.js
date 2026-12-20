/**
 * Stability Image APIs moved to Comfy on 2026-12-10.
 * Compatibility host keeps the same paths; only base URL + API key change.
 * @see https://kb.stability.ai/knowledge-base/transitioning-stability-ai-image-3d-api-endpoints-to-comfyui
 * @see https://docs.comfy.org/development/comfy-router/stability-migration
 */

'use strict';

const DEFAULT_HOST = 'stability.comfy.org';
const LEGACY_HOST = 'api.stability.ai';

function comfyApiKey() {
	return String(process.env.COMFY_API_KEY || '').trim();
}

function stabilityImageHost() {
	const raw = String(process.env.STABILITY_IMAGE_API_HOST || DEFAULT_HOST)
		.trim()
		.replace(/^https?:\/\//i, '')
		.replace(/\/+$/, '');
	return raw || DEFAULT_HOST;
}

/**
 * Auth + host for text-to-image / upscale. Prefers Comfy; refuses the retired
 * Stability-only key path when host is the Comfy compatibility service.
 * @returns {{ hostname: string, apiKey: string, provider: 'comfy'|'stability' }}
 */
function stabilityImageAuth() {
	const hostname = stabilityImageHost();
	const comfyKey = comfyApiKey();
	const legacyKey = String(process.env.STABILITY_API_KEY || '').trim();
	const onComfy = /comfy\.org$/i.test(hostname) || hostname === DEFAULT_HOST;

	if (onComfy) {
		if (!comfyKey) {
			throw new Error(
				'COMFY_API_KEY not configured. Stability image endpoints moved to Comfy (2026-12-10); create a key at https://platform.comfy.org and add credits.',
			);
		}
		return { hostname, apiKey: comfyKey, provider: 'comfy' };
	}

	const apiKey = comfyKey || legacyKey;
	if (!apiKey) {
		throw new Error('COMFY_API_KEY (or STABILITY_API_KEY) not configured in .env');
	}
	return {
		hostname,
		apiKey,
		provider: comfyKey ? 'comfy' : 'stability',
	};
}

function isRetiredStabilityHostError(statusCode, bodyText) {
	const text = String(bodyText || '');
	return (
		Number(statusCode) === 410 ||
		/endpoint_sunset|endpoint has been retired|has been retired/i.test(text)
	);
}

module.exports = {
	DEFAULT_HOST,
	LEGACY_HOST,
	comfyApiKey,
	stabilityImageHost,
	stabilityImageAuth,
	isRetiredStabilityHostError,
};
