#!/usr/bin/env node
/**
 * Quick probe: is wrap-image generation auth pointed at a live host?
 * Usage (from WrrapdServer): node scripts/probe-image-api.js
 * Does not spend credits unless --generate is passed.
 */
'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const https = require('https');
const stabilityComfy = require('../lib/stability-comfy');

function get(hostname, path, apiKey) {
	return new Promise((resolve, reject) => {
		const req = https.request(
			{
				hostname,
				path,
				method: 'GET',
				headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
			},
			(res) => {
				let data = '';
				res.on('data', (c) => (data += c));
				res.on('end', () => resolve({ status: res.statusCode, body: data }));
			},
		);
		req.on('error', reject);
		req.setTimeout(20000, () => {
			req.destroy();
			reject(new Error('timeout'));
		});
		req.end();
	});
}

async function main() {
	let auth;
	try {
		auth = stabilityComfy.stabilityImageAuth();
	} catch (e) {
		console.error('FAIL auth:', e.message);
		process.exit(2);
	}
	console.log('provider=', auth.provider, 'host=', auth.hostname);

	// Compatibility stubs on Comfy; on retired Stability image host this may 410.
	const probe = await get(auth.hostname, '/v1/user/account', auth.apiKey);
	console.log('GET /v1/user/account →', probe.status, probe.body.slice(0, 200));

	if (stabilityComfy.isRetiredStabilityHostError(probe.status, probe.body)) {
		console.error('FAIL: host reports endpoint retirement. Switch to stability.comfy.org + COMFY_API_KEY.');
		process.exit(3);
	}
	if (probe.status === 401 || probe.status === 403) {
		console.error('FAIL: auth rejected. Check COMFY_API_KEY.');
		process.exit(4);
	}
	console.log('OK: auth reaches image host (account probe).');
}

main().catch((e) => {
	console.error('FAIL', e.message || e);
	process.exit(1);
});
