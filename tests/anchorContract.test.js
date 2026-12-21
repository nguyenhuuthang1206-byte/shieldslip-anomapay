import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import { compileAnchor } from '../scripts/compile-anchor.mjs';

test('ShieldSlipReceiptAnchor.sol compiles cleanly with solc 0.8.24 (0 errors, 0 warnings)', () => {
  const { artifact, warnings } = compileAnchor({ writeArtifact: false });
  assert.equal(warnings.length, 0, `Unexpected compiler warnings: ${warnings.map((w) => w.message).join('; ')}`);
  assert.ok(artifact.bytecode.startsWith('0x') && artifact.bytecode.length > 200);

  const iface = new ethers.Interface(artifact.abi);
  for (const fn of ['anchorPayrollBatch', 'revokePayrollBatch', 'revokeClaimLink', 'verifyActionTreeRoot', 'isClaimActive']) {
    assert.ok(iface.getFunction(fn), `Missing function ${fn}`);
  }
  for (const err of ['InvalidBatchId', 'InvalidActionTreeRoot', 'BatchAlreadyRevoked', 'UnauthorizedPayer', 'ClaimAlreadyRevoked']) {
    assert.ok(iface.getError(err), `Missing custom error ${err}`);
  }
});

test('ShieldSlipReceiptAnchor ABI encodes payroll anchoring and claim revocation cleanly', () => {
  const { artifact } = compileAnchor({ writeArtifact: false });
  const iface = new ethers.Interface(artifact.abi);
  const batchId = ethers.id('payroll-2026-12');
  const root = ethers.id('arm-root-01');
  const digest = ethers.id('encrypted-slips-01');
  const claimHash = ethers.id('claim-01');

  const d1 = iface.encodeFunctionData('anchorPayrollBatch', [batchId, root, digest, 3]);
  const d2 = iface.encodeFunctionData('revokeClaimLink', [claimHash]);
  const d3 = iface.encodeFunctionData('verifyActionTreeRoot', [batchId, root]);
  assert.ok(d1.startsWith('0x') && d2.startsWith('0x') && d3.startsWith('0x'));
});
