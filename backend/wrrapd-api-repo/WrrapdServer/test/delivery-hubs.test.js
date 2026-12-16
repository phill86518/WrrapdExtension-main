const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrrapd-hubs-'));
process.env.WRRAPD_DELIVERY_HUBS_PATH = path.join(tmpDir, 'delivery-hubs.json');
const hubs = require('../lib/delivery-hubs');

const ATLANTA = {
    name: 'Atlanta',
    kind: 'po-box',
    addressLine1: 'PO BOX 1234',
    city: 'Atlanta',
    state: 'GA',
    postalCode: '30303',
    phone: '(404) 555-0100',
};

test('missing file falls back to the Jacksonville hub', () => {
    const pick = hubs.publicHubForZip('30303');
    assert.equal(pick.hub.hubId, 'jax-1');
    assert.equal(pick.hub.addressLine1, '150 BUSCH DR #26067');
    assert.equal(pick.hub.postalCode, '32218');
    assert.deepEqual(pick.hub.shipLines, ['WRRAPD INC', '150 BUSCH DR #26067', 'JACKSONVILLE FL 32218']);
});

test('nearest active hub wins; unknown ZIP uses the default hub', () => {
    hubs.upsertHub(hubs.SEED_HUB);
    const { hub } = hubs.upsertHub(ATLANTA);
    assert.equal(hub.city, 'ATLANTA');
    assert.equal(hub.recipientFirstName, 'WRRAPD');

    assert.equal(hubs.publicHubForZip('30309').hub.hubId, hub.id);
    assert.equal(hubs.publicHubForZip('31401').hub.hubId, 'jax-1');
    assert.equal(hubs.publicHubForZip('32256').hub.hubId, 'jax-1');
    assert.equal(hubs.publicHubForZip('00000').hub.hubId, 'jax-1');
    assert.equal(hubs.publicHubForZip('').hub.hubId, 'jax-1');
    assert.equal(hubs.checkZip('30309').matched, 'nearest');

    hubs.setHubActive(hub.id, false);
    assert.equal(hubs.publicHubForZip('30309').hub.hubId, 'jax-1');
    hubs.setHubActive(hub.id, true);

    const report = hubs.getAdminReport(['30303', '30309', '32218', '32256']);
    const served = Object.fromEntries(report.hubs.map((h) => [h.id, h.servedAllowedZipCount]));
    assert.equal(served['jax-1'], 2);
    assert.equal(served[hub.id], 2);
});

test('cannot remove or pause the last active hub', () => {
    const { hubs: list } = hubs.loadHubs({ force: true });
    for (const h of list.filter((x) => x.id !== 'jax-1')) hubs.removeHub(h.id);
    assert.throws(() => hubs.removeHub('jax-1'), /at least one active hub/);
    assert.throws(() => hubs.setHubActive('jax-1', false), /at least one active hub/);
});

test('rejects incomplete or unmappable addresses', () => {
    assert.throws(() => hubs.upsertHub({ addressLine1: 'PO BOX 1', city: 'X', state: 'ZZ', postalCode: '30303' }));
    assert.throws(() => hubs.upsertHub({ addressLine1: 'PO BOX 1', city: 'X', state: 'GA', postalCode: '00000' }), /ZIP location index/);
});

test('shopper allowlist keeps only ZIPs within 50 miles of an active hub', () => {
    const live = require('../data/allowed-zip-codes.json');

    // Temp suite starts with Jacksonville only — Nassau allowlist ZIPs must drop.
    const jaxOnly = hubs.filterZipsWithinHubRadius(live.allowedZipCodes);
    assert.ok(jaxOnly.length > 0);
    assert.ok(jaxOnly.every((z) => String(z).startsWith('322')));
    assert.ok(jaxOnly.length < live.allowedZipCodes.length);

    const mixed = hubs.filterZipsWithinHubRadius(['32202', '32256', '30303', '33101', '00000', '']);
    assert.deepEqual(mixed, ['32202', '32256']);
    assert.equal(hubs.zipWithinActiveHubRadius('30303'), false);
    assert.equal(hubs.HUB_SERVICE_RADIUS_MILES, 50);

    // Elmont hub (live delivery-hubs.json) brings Nassau street ZIPs into range.
    // PO-box-only allowlist ZIPs with no centroid stay filtered out.
    hubs.upsertHub({
        id: 'hub-11003-ny-nassau-elmont-virginia-ave',
        name: 'NY-Nassau-Elmont',
        kind: 'street',
        addressLine1: '321 VIRGINIA AVE',
        city: 'ELMONT',
        state: 'NY',
        postalCode: '11003',
        active: true,
    });
    const served = hubs.filterZipsWithinHubRadius(live.allowedZipCodes);
    assert.ok(served.includes('32256'));
    assert.ok(served.includes('11003'));
    assert.ok(served.includes('11550'));
    assert.ok(served.every((z) => live.allowedZipCodes.includes(z)));
    assert.equal(hubs.zipWithinActiveHubRadius('11003'), true);
    assert.equal(hubs.zipWithinActiveHubRadius('11002'), false); // no centroid
});

test('an assigned giftee ZIP uses that hub when two hubs share a ZIP', () => {
    const street = hubs.upsertHub({
        id: 'atl-street',
        name: 'Atlanta street',
        kind: 'street',
        addressLine1: '100 PEACHTREE ST',
        city: 'ATLANTA',
        state: 'GA',
        postalCode: '30303',
    }).hub;
    const box = hubs.upsertHub({
        id: 'atl-box',
        name: 'Atlanta box',
        kind: 'po-box',
        addressLine1: 'PO BOX 999',
        city: 'ATLANTA',
        state: 'GA',
        postalCode: '30303',
    }).hub;
    hubs.assignZips(street.id, ['30309', '30309', 'bad']);
    assert.equal(hubs.publicHubForZip('30309').hub.hubId, street.id);
    assert.equal(hubs.publicHubForZip('30309').hub.addressLine1, '100 PEACHTREE ST');
    assert.equal(hubs.checkZip('30309').matched, 'assigned');

    hubs.assignZips(box.id, ['30309']);
    assert.equal(hubs.publicHubForZip('30309').hub.hubId, box.id);
    assert.equal(hubs.publicHubForZip('30309').hub.addressLine1, 'PO BOX 999');

    hubs.assignZips(street.id, ['30305'], { mode: 'add' });
    hubs.assignZips(box.id, ['30309'], { mode: 'add' });
    assert.equal(hubs.publicHubForZip('30305').hub.hubId, street.id);
    assert.equal(hubs.publicHubForZip('30309').hub.hubId, box.id);

    hubs.assignZips(box.id, []);
    const report = hubs.getAdminReport(['30309', '30305']);
    const boxRow = report.hubs.find((h) => h.id === box.id);
    const streetRow = report.hubs.find((h) => h.id === street.id);
    assert.deepEqual(boxRow.assignedZips, []);
    assert.ok(streetRow.servedZips.includes('30305'));
    assert.notEqual(hubs.checkZip('30309').matched, 'assigned');
});

test('recognizes any hub address on an order', () => {
    assert.equal(hubs.isHubAddress({ street: '150 Busch Dr #26067', postalCode: '32218' }), true);
    assert.equal(hubs.isHubAddress({ street: '12 Oak St', postalCode: '32218' }), false);
});

test.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
