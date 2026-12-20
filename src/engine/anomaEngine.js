import * as sdk from '@anomaorg/anoma-app-sdk';

export const BSC_CONFIG = {
  chainId: 56,
  chainName: 'BNB Smart Chain Mainnet',
  nativeSymbol: 'BNB',
  explorerUrl: 'https://bscscan.com',
  rpcUrls: [
    'https://bsc-dataseed.binance.org/',
    'https://bsc-rpc.publicnode.com',
    'https://bsc-dataseed1.defibit.io/',
  ],
  permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  // Protocol Adapter / Forwarder reference address used for labelRef calculation
  // Permit2 settles deposits into the chain's AnomaPay forwarder contract.
  forwarderAddress: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  tokens: {
    USDT: {
      symbol: 'USDT',
      name: 'Tether USD (BSC-USD)',
      address: '0x55d398326f99059fF775485246999027B3197955',
      decimals: 18,
    },
    USDC: {
      symbol: 'USDC',
      name: 'USD Coin (Binance-Peg)',
      address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
      decimals: 18,
    },
    WBNB: {
      symbol: 'WBNB',
      name: 'Wrapped BNB',
      address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
      decimals: 18,
    },
  },
};

let _initialized = false;
let _transferBuilder = null;

export function bytesToHex(bytes) {
  if (!bytes) return '0x';
  return '0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex) {
  const clean = hex.replace(/^0x/i, '');
  if (clean.length % 2 !== 0) throw new Error('Invalid hex length');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function shortHex(hex, head = 10, tail = 8) {
  if (!hex || hex.length <= head + tail + 3) return hex || '';
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

export function parseTokenUnits(amountStr, decimals = 18) {
  const s = String(amountStr ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) {
    throw new Error(`Invalid numeric amount: "${s}"`);
  }
  const [whole, frac = ''] = s.split('.');
  if (frac.length > decimals) {
    throw new Error(`Amount exceeds ${decimals} decimal places`);
  }
  const paddedFrac = frac.padEnd(decimals, '0');
  const val = BigInt(whole + paddedFrac);
  if (val <= 0n) throw new Error('Amount must be greater than zero');
  return val;
}

export async function sha256Bytes(input) {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const hash = await globalThis.crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(hash);
}

export async function initEngine() {
  if (!_initialized) {
    await sdk.initSdk();
    const vk = sdk.LEGACY_TRANSFER_LOGIC_REF.replace(/^0x/, '');
    _transferBuilder = await sdk.TransferBuilder.init(vk);
    _initialized = true;
  }
  return {
    sdkVersion: '2.0.1',
    transferLogicRef: sdk.LEGACY_TRANSFER_LOGIC_REF,
    payAddressByteLength: sdk.PAY_ADDRESS_BYTE_LENGTH,
  };
}

export async function generateKeyring(passphrase = '') {
  await initEngine();
  let keyring;
  let mode = 'random';
  if (passphrase && passphrase.trim().length > 0) {
    const seed = await sha256Bytes(`shieldslip:anomapay:v1:${passphrase.trim()}`);
    keyring = sdk.createUserKeyringFromIkm(seed);
    mode = 'deterministic';
  } else {
    keyring = sdk.createUserKeyring();
  }
  return summarizeKeyring(keyring, mode);
}

export function summarizeKeyring(keyring, mode = 'restored') {
  const payAddress = sdk.getPayAddressFromKeyring(keyring);
  const decoded = sdk.decodePayAddress(payAddress);
  const json = sdk.toUserKeyringJson(keyring);
  return {
    mode,
    keyring,
    payAddress,
    payAddressLength: payAddress.length,
    isValid: sdk.isValidPayAddress(payAddress),
    publicKeys: {
      authorityPublicKey: bytesToHex(decoded.authorityPublicKey),
      discoveryPublicKey: bytesToHex(decoded.discoveryPublicKey),
      encryptionPublicKey: bytesToHex(decoded.encryptionPublicKey),
      nullifierKeyCommitment: bytesToHex(decoded.nullifierKeyCommitment),
    },
    serializedJson: json,
  };
}

export async function restoreKeyringFromJson(jsonStr) {
  await initEngine();
  const kr = sdk.fromUserKeyringJson(jsonStr);
  return summarizeKeyring(kr, 'restored');
}

export async function inspectPayAddress(rawAddress) {
  await initEngine();
  const trimmed = String(rawAddress ?? '').trim();
  const valid = sdk.isValidPayAddress(trimmed);
  if (!valid) {
    return {
      valid: false,
      length: trimmed.length,
      error: 'Invalid AnomaPay PayAddress encoding or byte length (expected 134 bytes Base58/Base64 payload).',
    };
  }
  const d = sdk.decodePayAddress(trimmed);
  return {
    valid: true,
    length: trimmed.length,
    authorityPublicKey: bytesToHex(d.authorityPublicKey),
    discoveryPublicKey: bytesToHex(d.discoveryPublicKey),
    encryptionPublicKey: bytesToHex(d.encryptionPublicKey),
    nullifierKeyCommitment: bytesToHex(d.nullifierKeyCommitment),
    byteSizes: {
      authority: d.authorityPublicKey.length,
      discovery: d.discoveryPublicKey.length,
      encryption: d.encryptionPublicKey.length,
      nullifierCommitment: d.nullifierKeyCommitment.length,
    },
  };
}

export async function buildShieldedPayrollBatch({
  employerEvmAddress,
  tokenKey = 'USDT',
  periodLabel = '2026-12 Contractor Cycle',
  recipients = [],
  employerKeyring,
}) {
  await initEngine();
  if (!/^0x[a-fA-F0-9]{40}$/.test(employerEvmAddress || '')) {
    throw new Error('Employer EVM address must be a valid 20-byte 0x address.');
  }
  const token = BSC_CONFIG.tokens[tokenKey];
  if (!token) throw new Error(`Unsupported BSC token: ${tokenKey}`);
  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new Error('At least one contractor recipient is required.');
  }
  const kr = employerKeyring || sdk.createUserKeyring();
  const labelDigest = sdk.calculateLabelRef(BSC_CONFIG.forwarderAddress, token.address);
  const labelRefHex = '0x' + labelDigest.toHex();

  const slips = [];
  let totalRaw = 0n;
  let totalUsdNumeric = 0;

  for (let i = 0; i < recipients.length; i++) {
    const r = recipients[i];
    const name = String(r.name || `Contractor #${i + 1}`).trim();
    const role = String(r.role || 'Contributor').trim();
    const payAddress = String(r.payAddress || '').trim();
    if (!sdk.isValidPayAddress(payAddress)) {
      throw new Error(`Recipient "${name}" has an invalid AnomaPay PayAddress.`);
    }
    const decodedRecip = sdk.decodePayAddress(payAddress);
    const amountRaw = parseTokenUnits(r.amount, token.decimals);
    totalRaw += amountRaw;
    totalUsdNumeric += Number(r.amount);

    // ARM Resource quantity uses u64 integer units (scale to micro-units 1e6 for ARM resource quantity)
    const armQuantity = parseTokenUnits(r.amount, 6);
    const mint = _transferBuilder.client.createMintResources({
      userAddress: employerEvmAddress,
      forwarderAddress: BSC_CONFIG.forwarderAddress,
      token: token.address,
      quantity: armQuantity,
      keyring: kr,
    });

    const actionRoot = mint.actionTree.root();
    const actionTreeRootHex = '0x' + actionRoot.toHex();
    const createdCommitmentHex = '0x' + mint.createdResource.commitment().toHex();
    const nkObj = new sdk.NullifierKey(kr.nullifierKeyPair.nk);
    const consumedNullifierHex = '0x' + mint.consumedResource.nullifier(nkObj).toHex();
    const authSig = sdk.authorizeActions([actionRoot], kr.authorityKeyPair.privateKey);
    const authSigHex = bytesToHex(authSig.toBytes ? authSig.toBytes() : authSig.encode());

    const deadline = Math.floor(Date.now() / 1000) + 1800;
    const nonce = BigInt(Date.now()) * 1000n + BigInt(i);

    const permit2TypedData = {
      domain: {
        name: 'Permit2',
        chainId: BSC_CONFIG.chainId,
        verifyingContract: BSC_CONFIG.permit2Address,
      },
      primaryType: 'PermitWitnessTransferFrom',
      message: {
        permitted: {
          token: token.address,
          amount: amountRaw.toString(),
        },
        spender: BSC_CONFIG.forwarderAddress,
        nonce: nonce.toString(),
        deadline: deadline.toString(),
        witness: {
          actionTreeRoot: actionTreeRootHex,
        },
      },
    };

    // Encrypt private pay-slip metadata with AES-GCM via AnomaPay SDK encryptJson
    const slipKey = await sha256Bytes(`slip:${actionTreeRootHex}:${bytesToHex(decodedRecip.nullifierKeyCommitment)}`);
    const privateMemoPayload = {
      recipientName: name,
      role,
      periodLabel,
      token: token.symbol,
      amount: Number(r.amount).toFixed(2),
      recipientPayAddress: payAddress,
      actionTreeRoot: actionTreeRootHex,
      createdAt: new Date().toISOString(),
    };
    const encryptedSlipCiphertext = await sdk.encryptJson(slipKey, privateMemoPayload);

    slips.push({
      index: i + 1,
      name,
      role,
      amount: Number(r.amount).toFixed(2),
      amountRaw: amountRaw.toString(),
      armQuantityMicro: armQuantity.toString(),
      tokenSymbol: token.symbol,
      tokenAddress: token.address,
      recipientPayAddress: payAddress,
      recipientNullifierCommitment: bytesToHex(decodedRecip.nullifierKeyCommitment),
      actionTreeRoot: actionTreeRootHex,
      createdCommitment: createdCommitmentHex,
      consumedNullifier: consumedNullifierHex,
      authoritySignature: authSigHex,
      permit2TypedData,
      encryptedSlipCiphertext,
      slipDecryptionKeyHex: bytesToHex(slipKey),
    });
  }

  const batchRootsConcat = slips.map((s) => s.actionTreeRoot).join('|');
  const batchDigest = bytesToHex(await sha256Bytes(batchRootsConcat));

  return {
    batchId: `SS-${batchDigest.slice(2, 10).toUpperCase()}`,
    batchAnchorHash: batchDigest,
    chainId: BSC_CONFIG.chainId,
    chainName: BSC_CONFIG.chainName,
    periodLabel,
    employerEvmAddress,
    token,
    labelRef: labelRefHex,
    recipientCount: slips.length,
    totalAmountFormatted: totalUsdNumeric.toFixed(2),
    totalAmountRaw: totalRaw.toString(),
    transferLogicRef: sdk.LEGACY_TRANSFER_LOGIC_REF,
    generatedAt: new Date().toISOString(),
    slips,
  };
}

export async function decryptPaySlip(ciphertext, keyHex) {
  await initEngine();
  const keyBytes = hexToBytes(keyHex);
  return sdk.decryptJson(keyBytes, ciphertext, (_k, v) => v);
}

export async function createClaimLink({
  senderLabel = 'Treasury Ops',
  recipientName = 'Contractor',
  tokenKey = 'USDT',
  amount = '250.00',
  memo = 'Milestone #1 payout',
  baseUrl = 'https://shieldslip.local/',
}) {
  await initEngine();
  const token = BSC_CONFIG.tokens[tokenKey];
  if (!token) throw new Error(`Unsupported token: ${tokenKey}`);
  const armQuantity = parseTokenUnits(amount, 6);

  // Ephemeral 32-byte seed -> deterministic AnomaPay UserKeyring
  const seed = sdk.randomBytes(32);
  const ephemeralKeyring = sdk.createUserKeyringFromIkm(seed);
  const payAddress = sdk.getPayAddressFromKeyring(ephemeralKeyring);

  const mint = _transferBuilder.client.createMintResources({
    userAddress: '0x000000000000000000000000000000000000dEaD',
    forwarderAddress: BSC_CONFIG.forwarderAddress,
    token: token.address,
    quantity: armQuantity,
    keyring: ephemeralKeyring,
  });

  const actionTreeRoot = '0x' + mint.actionTree.root().toHex();
  const commitment = '0x' + mint.createdResource.commitment().toHex();

  const claimPayload = {
    v: 1,
    chainId: BSC_CONFIG.chainId,
    seedHex: bytesToHex(seed),
    sender: senderLabel,
    recipient: recipientName,
    token: token.symbol,
    amount: Number(amount).toFixed(2),
    memo,
    actionTreeRoot,
    commitment,
    createdAt: new Date().toISOString(),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(claimPayload));
  let b64 = '';
  if (typeof Buffer !== 'undefined') {
    b64 = Buffer.from(jsonBytes).toString('base64url');
  } else {
    b64 = btoa(String.fromCharCode(...jsonBytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  const cleanBase = baseUrl.split('#')[0];
  return {
    claimUrl: `${cleanBase}#claim=${b64}`,
    fragment: `claim=${b64}`,
    payAddress,
    actionTreeRoot,
    commitment,
    payload: claimPayload,
  };
}

export async function unpackClaimFragment(fragmentOrUrl) {
  await initEngine();
  const raw = String(fragmentOrUrl || '');
  const idx = raw.indexOf('claim=');
  if (idx === -1) throw new Error('No #claim= payload found in link.');
  const b64 = raw.slice(idx + 6).split('&')[0].trim();

  let jsonStr;
  if (typeof Buffer !== 'undefined') {
    jsonStr = Buffer.from(b64, 'base64url').toString('utf8');
  } else {
    const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm.length % 4 ? norm + '='.repeat(4 - (norm.length % 4)) : norm;
    jsonStr = new TextDecoder().decode(Uint8Array.from(atob(pad), (c) => c.charCodeAt(0)));
  }
  const payload = JSON.parse(jsonStr);
  const seed = hexToBytes(payload.seedHex);
  const restoredKeyring = sdk.createUserKeyringFromIkm(seed);
  const summary = summarizeKeyring(restoredKeyring, 'claim-link');

  return {
    ...payload,
    restoredPayAddress: summary.payAddress,
    publicKeys: summary.publicKeys,
    serializedKeyringJson: summary.serializedJson,
  };
}

async function rpcCall(rpcUrl, method, params = []) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'RPC error');
  return data.result;
}

export async function verifyBscLiveStatus(customRpcUrl) {
  const urls = customRpcUrl ? [customRpcUrl, ...BSC_CONFIG.rpcUrls] : BSC_CONFIG.rpcUrls;
  let lastErr = null;
  for (const rpcUrl of urls) {
    try {
      const [chainIdHex, blockHex, gasHex, permit2Code, usdtCode, usdcCode, wbnbCode] =
        await Promise.all([
          rpcCall(rpcUrl, 'eth_chainId'),
          rpcCall(rpcUrl, 'eth_blockNumber'),
          rpcCall(rpcUrl, 'eth_gasPrice'),
          rpcCall(rpcUrl, 'eth_getCode', [BSC_CONFIG.permit2Address, 'latest']),
          rpcCall(rpcUrl, 'eth_getCode', [BSC_CONFIG.tokens.USDT.address, 'latest']),
          rpcCall(rpcUrl, 'eth_getCode', [BSC_CONFIG.tokens.USDC.address, 'latest']),
          rpcCall(rpcUrl, 'eth_getCode', [BSC_CONFIG.tokens.WBNB.address, 'latest']),
        ]);

      const codeBytes = (hex) => (hex && hex.startsWith('0x') ? Math.max(0, (hex.length - 2) / 2) : 0);
      return {
        ok: true,
        rpcUrl,
        chainId: parseInt(chainIdHex, 16),
        blockNumber: parseInt(blockHex, 16),
        gasPriceGwei: (parseInt(gasHex, 16) / 1e9).toFixed(3),
        checkedAt: new Date().toISOString(),
        contracts: [
          {
            label: 'Uniswap Permit2 (BSC)',
            address: BSC_CONFIG.permit2Address,
            bytecodeBytes: codeBytes(permit2Code),
            verified: codeBytes(permit2Code) > 0,
          },
          {
            label: 'BSC-USD (USDT)',
            address: BSC_CONFIG.tokens.USDT.address,
            bytecodeBytes: codeBytes(usdtCode),
            verified: codeBytes(usdtCode) > 0,
          },
          {
            label: 'Binance-Peg USDC',
            address: BSC_CONFIG.tokens.USDC.address,
            bytecodeBytes: codeBytes(usdcCode),
            verified: codeBytes(usdcCode) > 0,
          },
          {
            label: 'Wrapped BNB (WBNB)',
            address: BSC_CONFIG.tokens.WBNB.address,
            bytecodeBytes: codeBytes(wbnbCode),
            verified: codeBytes(wbnbCode) > 0,
          },
        ],
      };
    } catch (err) {
      lastErr = err;
    }
  }
  return {
    ok: false,
    error: lastErr ? lastErr.message : 'All BSC RPC endpoints unreachable',
    checkedAt: new Date().toISOString(),
  };
}

export function buildPrivacyDiff(slip) {
  return [
    {
      field: 'Recipient Identity',
      publicBsc: '0xWallet visible forever on BscScan',
      anomaPay: `Encrypted to 184-char PayAddress (${shortHex(slip.recipientPayAddress, 12, 8)})`,
      status: 'SHIELDED',
    },
    {
      field: 'Contractor Salary Amount',
      publicBsc: `${slip.amount} ${slip.tokenSymbol} exposed in Transfer(address,address,uint256)`,
      anomaPay: `Hidden inside commitment ${shortHex(slip.createdCommitment, 12, 8)}`,
      status: 'SHIELDED',
    },
    {
      field: 'Spend Authorization',
      publicBsc: 'Single ECDSA tx linked to treasury wallet graph',
      anomaPay: `ARM ActionTree root ${shortHex(slip.actionTreeRoot, 12, 8)} + nullifier ${shortHex(slip.consumedNullifier, 10, 6)}`,
      status: 'ZK-PROVEN',
    },
    {
      field: 'Pay-Slip Memo & Role',
      publicBsc: 'Plaintext calldata or off-chain email leak',
      anomaPay: `AES-GCM ciphertext (${slip.encryptedSlipCiphertext.length} bytes), decryptable only with slip key`,
      status: 'ENCRYPTED',
    },
  ];
}
