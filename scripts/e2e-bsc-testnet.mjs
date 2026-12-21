import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ethers } from 'ethers';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DEPLOY_FILE = path.join(ROOT, 'deployments', 'bsc-testnet.json');
const ARTIFACT_FILE = path.join(ROOT, 'artifacts', 'ShieldSlipReceiptAnchor.json');

const BSC_TESTNET_RPCS = [
  process.env.BSC_TESTNET_RPC,
  'https://bsc-testnet-rpc.publicnode.com',
  'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
].filter(Boolean);

async function connectRpc() {
  for (const url of BSC_TESTNET_RPCS) {
    try {
      const provider = new ethers.JsonRpcProvider(url, 97, { staticNetwork: true });
      await provider.getBlockNumber();
      return { provider, url };
    } catch {}
  }
  throw new Error('No reachable BSC Testnet RPC');
}

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY');
  if (!fs.existsSync(DEPLOY_FILE)) throw new Error('Run deploy:testnet first');

  const deployment = JSON.parse(fs.readFileSync(DEPLOY_FILE, 'utf8'));
  const artifact = JSON.parse(fs.readFileSync(ARTIFACT_FILE, 'utf8'));
  const { provider } = await connectRpc();
  const wallet = new ethers.Wallet(pk, provider);
  const anchor = new ethers.Contract(deployment.address, artifact.abi, wallet);

  const batchId = ethers.id(`shieldslip-e2e-${Date.now()}`);
  const actionTreeRoot = ethers.id('arm-action-tree-root-sample');
  const slipDigest = ethers.id('aes-gcm-encrypted-slip-bundle');
  const claimHash = ethers.id(`claim-link-${Date.now()}`);

  // Negative check #1: zero actionTreeRoot must revert
  let rejectedZeroRoot = false;
  try {
    await anchor.anchorPayrollBatch.staticCall(batchId, ethers.ZeroHash, slipDigest, 2);
  } catch {
    rejectedZeroRoot = true;
  }

  const anchorTx = await anchor.anchorPayrollBatch(batchId, actionTreeRoot, slipDigest, 2);
  const anchorReceipt = await anchorTx.wait(1);
  const verifiedRoot = await anchor.verifyActionTreeRoot(batchId, actionTreeRoot);
  const claimActiveBefore = await anchor.isClaimActive(batchId, claimHash);

  // Revoke claim link & verify inactive
  const revokeClaimTx = await anchor.revokeClaimLink(claimHash);
  await revokeClaimTx.wait(1);
  const claimActiveAfter = await anchor.isClaimActive(batchId, claimHash);

  // Negative check #2: duplicate claim revoke must revert
  let rejectedDuplicateClaimRevoke = false;
  try {
    await anchor.revokeClaimLink.staticCall(claimHash);
  } catch {
    rejectedDuplicateClaimRevoke = true;
  }

  console.log(JSON.stringify({
    anchor: deployment.address,
    batchId,
    anchorTx: `https://testnet.bscscan.com/tx/${anchorTx.hash}`,
    anchorBlock: anchorReceipt.blockNumber,
    revokeClaimTx: `https://testnet.bscscan.com/tx/${revokeClaimTx.hash}`,
    checks: {
      rejectedZeroRoot,
      verifiedRoot,
      claimActiveBefore,
      claimRevokedCleanly: !claimActiveAfter,
      rejectedDuplicateClaimRevoke,
    },
    remainingDeployerTbnb: ethers.formatEther(await provider.getBalance(wallet.address)),
  }, null, 2));
}

main().catch((err) => {
  console.error('E2E error:', err.message);
  process.exit(1);
});
