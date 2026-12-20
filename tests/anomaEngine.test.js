import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Shim file:// fetch in Node.js so @anomaorg/arm-bindings loads local .wasm cleanly
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const s = typeof url === 'string' ? url : url.href;
  if (s.startsWith('file://')) {
    const buf = fs.readFileSync(fileURLToPath(s));
    return new Response(buf, { headers: { 'content-type': 'application/wasm' } });
  }
  return origFetch(url, init);
};

import {
  BSC_CONFIG,
  initEngine,
  generateKeyring,
  restoreKeyringFromJson,
  inspectPayAddress,
  buildShieldedPayrollBatch,
  decryptPaySlip,
  createClaimLink,
  unpackClaimFragment,
  verifyBscLiveStatus,
  buildPrivacyDiff,
} from '../src/engine/anomaEngine.js';

test('1. Rust-WASM AnomaPay SDK initializes with valid transferLogicRef', async () => {
  const info = await initEngine();
  assert.equal(info.sdkVersion, '2.0.1');
  assert.match(info.transferLogicRef, /^0x[a-f0-9]{64}$/i);
  assert.ok(info.payAddressByteLength > 100);
});

test('2. Deterministic & random 4-keypair UserKeyring + PayAddress validation', async () => {
  const randomKr = await generateKeyring();
  assert.equal(randomKr.isValid, true);
  assert.ok(randomKr.payAddress.length >= 180);

  const det1 = await generateKeyring('shieldslip-test-seed-2026');
  const det2 = await generateKeyring('shieldslip-test-seed-2026');
  assert.equal(det1.payAddress, det2.payAddress);
  assert.equal(det1.publicKeys.authorityPublicKey, det2.publicKeys.authorityPublicKey);

  const restored = await restoreKeyringFromJson(det1.serializedJson);
  assert.equal(restored.payAddress, det1.payAddress);

  const inspected = await inspectPayAddress(det1.payAddress);
  assert.equal(inspected.valid, true);
  assert.equal(inspected.byteSizes.authority, 33);
  assert.equal(inspected.byteSizes.nullifierCommitment, 32);

  const invalid = await inspectPayAddress('not-a-valid-pay-address');
  assert.equal(invalid.valid, false);
});

test('3. Shielded Payroll batch builds real ARM ActionTree roots, commitments, nullifiers & encrypted slips', async () => {
  const employer = await generateKeyring('employer-treasury-seed');
  const alice = await generateKeyring('contractor-alice');
  const bob = await generateKeyring('contractor-bob');

  const batch = await buildShieldedPayrollBatch({
    employerEvmAddress: '0xF09230db86A38e6fA8bB47e4736E6370Cfd0e064',
    tokenKey: 'USDT',
    periodLabel: 'Dec 2026 Sprint',
    employerKeyring: employer.keyring,
    recipients: [
      { name: 'Alice Chen', role: 'Protocol Engineer', payAddress: alice.payAddress, amount: '3200.50' },
      { name: 'Bob Tran', role: 'Security Auditor', payAddress: bob.payAddress, amount: '1850.00' },
    ],
  });

  assert.equal(batch.chainId, 56);
  assert.equal(batch.recipientCount, 2);
  assert.equal(batch.totalAmountFormatted, '5050.50');
  assert.match(batch.labelRef, /^0x[a-f0-9]{64}$/i);

  for (const slip of batch.slips) {
    assert.match(slip.actionTreeRoot, /^0x[a-f0-9]{64}$/i);
    assert.match(slip.createdCommitment, /^0x[a-f0-9]{64}$/i);
    assert.match(slip.consumedNullifier, /^0x[a-f0-9]{64}$/i);
    assert.equal(slip.permit2TypedData.domain.chainId, 56);
    assert.equal(slip.permit2TypedData.domain.verifyingContract, BSC_CONFIG.permit2Address);
    assert.equal(slip.permit2TypedData.message.witness.actionTreeRoot, slip.actionTreeRoot);

    const decrypted = await decryptPaySlip(slip.encryptedSlipCiphertext, slip.slipDecryptionKeyHex);
    assert.equal(decrypted.recipientName, slip.name);
    assert.equal(decrypted.amount, slip.amount);
  }

  const diff = buildPrivacyDiff(batch.slips[0]);
  assert.equal(diff.length, 4);
  assert.equal(diff[0].status, 'SHIELDED');
});

test('4. Rejects invalid PayAddress or non-positive amount in payroll batch', async () => {
  await assert.rejects(
    () =>
      buildShieldedPayrollBatch({
        employerEvmAddress: '0xF09230db86A38e6fA8bB47e4736E6370Cfd0e064',
        tokenKey: 'USDT',
        recipients: [{ name: 'Bad', payAddress: 'invalid', amount: '100' }],
      }),
    /invalid AnomaPay PayAddress/i
  );
});

test('5. Ephemeral Private Claim Link roundtrip restores exact AnomaPay PayAddress', async () => {
  const claim = await createClaimLink({
    senderLabel: 'DAO Ops',
    recipientName: 'Minh Le',
    tokenKey: 'USDC',
    amount: '420.00',
    memo: 'Bounty payout #12',
    baseUrl: 'https://nguyenhuuthang1206-byte.github.io/shieldslip-anomapay/',
  });

  assert.ok(claim.claimUrl.includes('#claim='));
  assert.match(claim.actionTreeRoot, /^0x[a-f0-9]{64}$/i);

  const unpacked = await unpackClaimFragment(claim.claimUrl);
  assert.equal(unpacked.restoredPayAddress, claim.payAddress);
  assert.equal(unpacked.amount, '420.00');
  assert.equal(unpacked.token, 'USDC');
  assert.equal(unpacked.recipient, 'Minh Le');
});

test('6. Live BNB Smart Chain Mainnet RPC verifies chainId 56 and deployed Permit2/USDT/USDC bytecode', async () => {
  const status = await verifyBscLiveStatus();
  assert.equal(status.ok, true, `BSC RPC failed: ${status.error}`);
  assert.equal(status.chainId, 56);
  assert.ok(status.blockNumber > 40_000_000);
  for (const c of status.contracts) {
    assert.equal(c.verified, true, `Contract ${c.label} missing bytecode`);
    assert.ok(c.bytecodeBytes > 1000);
  }
});
