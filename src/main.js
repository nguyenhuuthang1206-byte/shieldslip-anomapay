import './styles/app.css';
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
  shortHex,
} from './engine/anomaEngine.js';

const state = {
  ready: false,
  sdkInfo: null,
  theme: 'light',
  activeTab: 'payroll',
  employerKeyring: null,
  inspectorInput: '',
  inspectorResult: null,
  employerEvmAddress: '0xF09230db86A38e6fA8bB47e4736E6370Cfd0e064',
  tokenKey: 'USDT',
  periodLabel: 'Dec 2026 Contractor Cycle',
  recipients: [],
  payrollBatch: null,
  decryptedSlipIndex: null,
  decryptedSlipData: null,
  claimForm: {
    senderLabel: 'Northwind DAO Ops',
    recipientName: 'Minh Le (Audit)',
    tokenKey: 'USDT',
    amount: '450.00',
    memo: 'Q4 Security Review Milestone',
  },
  generatedClaim: null,
  unpackedClaim: null,
  bscLive: null,
  bscLoading: false,
  errorMsg: '',
};

let toastTimer = null;
function showToast(msg) {
  let el = document.getElementById('toast-el');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-el';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

async function copyText(text, label = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${label} copied`);
  } catch {
    showToast('Copy unavailable in this context');
  }
}

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Downloaded ${filename}`);
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function boot() {
  try {
    state.sdkInfo = await initEngine();
    state.employerKeyring = await generateKeyring('shieldslip-treasury-demo-bsc');
    const c1 = await generateKeyring('contractor-linh-protocol');
    const c2 = await generateKeyring('contractor-david-security');
    const c3 = await generateKeyring('contractor-hana-design');

    state.recipients = [
      { name: 'Linh Nguyen', role: 'Protocol Engineer', payAddress: c1.payAddress, amount: '3400.00' },
      { name: 'David Park', role: 'ZK Security Auditor', payAddress: c2.payAddress, amount: '2650.00' },
      { name: 'Hana Sato', role: 'Product Designer', payAddress: c3.payAddress, amount: '1950.00' },
    ];
    state.inspectorInput = c1.payAddress;
    state.inspectorResult = await inspectPayAddress(c1.payAddress);

    state.payrollBatch = await buildShieldedPayrollBatch({
      employerEvmAddress: state.employerEvmAddress,
      tokenKey: state.tokenKey,
      periodLabel: state.periodLabel,
      recipients: state.recipients,
      employerKeyring: state.employerKeyring.keyring,
    });

    if (window.location.hash && window.location.hash.includes('claim=')) {
      try {
        state.unpackedClaim = await unpackClaimFragment(window.location.hash);
        state.activeTab = 'claims';
      } catch (err) {
        state.errorMsg = err.message;
      }
    }

    state.ready = true;
    render();
    refreshBscStatus();
  } catch (err) {
    state.errorMsg = `SDK initialization failed: ${err.message}`;
    render();
  }
}

async function refreshBscStatus() {
  state.bscLoading = true;
  render();
  state.bscLive = await verifyBscLiveStatus();
  state.bscLoading = false;
  render();
}

async function compilePayroll() {
  state.errorMsg = '';
  state.decryptedSlipIndex = null;
  state.decryptedSlipData = null;
  try {
    state.payrollBatch = await buildShieldedPayrollBatch({
      employerEvmAddress: state.employerEvmAddress,
      tokenKey: state.tokenKey,
      periodLabel: state.periodLabel,
      recipients: state.recipients,
      employerKeyring: state.employerKeyring.keyring,
    });
    showToast(`Compiled ${state.payrollBatch.recipientCount} shielded ARM slips`);
  } catch (err) {
    state.errorMsg = err.message;
  }
  render();
}

function renderTopbar() {
  const bscBadge = state.bscLive?.ok
    ? `<span class="badge badge-ok"><span class="dot"></span>BSC #${state.bscLive.chainId} · Block ${state.bscLive.blockNumber.toLocaleString()}</span>`
    : `<span class="badge badge-warn"><span class="dot"></span>${state.bscLoading ? 'Probing BSC RPC...' : 'BSC RPC Offline'}</span>`;

  return `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <img src="./logo.png" alt="ShieldSlip logo" class="brand-logo" />
          <div>
            <div class="brand-title">ShieldSlip</div>
            <div class="brand-sub">AnomaPay Shielded Payroll Desk · BNB Smart Chain</div>
          </div>
        </div>
        <div class="topbar-actions">
          ${bscBadge}
          <button class="btn btn-sm" id="btn-theme" type="button">
            ${state.theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
        </div>
      </div>
    </header>
  `;
}

function renderHero() {
  const blockText = state.bscLive?.ok
    ? `#${state.bscLive.blockNumber.toLocaleString()}`
    : state.bscLoading
      ? 'Connecting...'
      : 'Retry RPC';
  const permit2Contract = state.bscLive?.contracts?.[0];
  const permit2Text = permit2Contract?.verified
    ? `${permit2Contract.bytecodeBytes.toLocaleString()} bytes`
    : 'Pending probe';
  const totalOut = state.payrollBatch
    ? `${Number(state.payrollBatch.totalAmountFormatted).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${state.payrollBatch.token.symbol}`
    : '0.00 USDT';

  return `
    <section class="hero">
      <div class="hero-top">
        <div>
          <h1>Private contractor payroll on BNB Chain, without exposing salaries on BscScan.</h1>
          <p class="hero-lead">
            ShieldSlip compiles Anoma Resource Machine (ARM) commitments, ActionTree roots, Permit2 witness payloads,
            and AES-GCM pay slips locally in Rust-WASM using <code>@anomaorg/anoma-app-sdk@2.0.1</code>.
          </p>
        </div>
      </div>
      <div class="kpi-strip">
        <div class="kpi-cell">
          <div class="kpi-label">AnomaPay SDK Runtime</div>
          <div class="kpi-value">Rust-WASM v${state.sdkInfo?.sdkVersion || '2.0.1'}</div>
          <div class="kpi-meta">Client-side ARM + secp256k1</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-label">BNB Smart Chain Live Head</div>
          <div class="kpi-value">${blockText}</div>
          <div class="kpi-meta">Chain ID 56 · ${state.bscLive?.ok ? `${state.bscLive.gasPriceGwei} Gwei` : 'Public RPC'}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-label">Permit2 Contract Verified</div>
          <div class="kpi-value">${permit2Text}</div>
          <div class="kpi-meta mono">0x0000...78BA3 (eth_getCode)</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-label">BSC Testnet Anchor (97)</div>
          <div class="kpi-value"><a href="https://testnet.bscscan.com/address/0xc158EAA9281756B164737549d4112CFD307D574c" target="_blank" rel="noreferrer" style="color:inherit;text-decoration:underline">0xc158...574c</a></div>
          <div class="kpi-meta"><a href="https://repo.sourcify.dev/97/0xc158EAA9281756B164737549d4112CFD307D574c" target="_blank" rel="noreferrer">Sourcify exact_match</a> · E2E live</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-label">Active Shielded Batch</div>
          <div class="kpi-value">${totalOut}</div>
          <div class="kpi-meta">${state.payrollBatch?.recipientCount || 0} slips · 0 plaintext amounts</div>
        </div>
      </div>
    </section>
  `;
}

function renderTabs() {
  const tabs = [
    { id: 'payroll', label: '1. Shielded Payroll' },
    { id: 'keyring', label: '2. Pay Address & Keyring' },
    { id: 'claims', label: '3. Private Claim Links' },
    { id: 'live', label: '4. Live BSC & Privacy Diff' },
  ];
  return `
    <nav class="tabs" role="tablist" aria-label="Workbench sections">
      ${tabs
        .map(
          (t) =>
            `<button class="tab-btn ${state.activeTab === t.id ? 'active' : ''}" role="tab" aria-selected="${state.activeTab === t.id}" data-tab="${t.id}" type="button">${t.label}</button>`
        )
        .join('')}
    </nav>
  `;
}

function renderPayrollTab() {
  const batch = state.payrollBatch;
  return `
    <div class="grid-12">
      <div class="col-7">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Contractor Payroll Sheet</h2>
              <p class="panel-sub">Every payout compiles into an ARM shielded resource commitment bound to Permit2 on BSC.</p>
            </div>
            <div class="btn-row">
              <button class="btn btn-sm" id="btn-add-recipient" type="button">+ Add Contractor</button>
              <button class="btn btn-primary btn-sm" id="btn-compile-payroll" type="button">Compile ARM Batch</button>
            </div>
          </div>

          <div class="form-row-3">
            <div class="field">
              <label for="inp-employer">Treasury EVM Address (BSC)</label>
              <input id="inp-employer" class="input mono" value="${esc(state.employerEvmAddress)}" />
            </div>
            <div class="field">
              <label for="inp-period">Payroll Cycle</label>
              <input id="inp-period" class="input" value="${esc(state.periodLabel)}" />
            </div>
            <div class="field">
              <label for="sel-token">BSC Token</label>
              <select id="sel-token" class="select">
                ${Object.keys(BSC_CONFIG.tokens)
                  .map((k) => `<option value="${k}" ${state.tokenKey === k ? 'selected' : ''}>${k} (${BSC_CONFIG.tokens[k].name})</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Contractor</th>
                  <th>Role</th>
                  <th>AnomaPay PayAddress (184 chars)</th>
                  <th style="text-align:right">Amount (${state.tokenKey})</th>
                  <th scope="col"><span style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0">Action</span></th>
                </tr>
              </thead>
              <tbody>
                ${state.recipients
                  .map(
                    (r, i) => `
                  <tr>
                    <td><input class="input" aria-label="Contractor ${i + 1} name" data-r-field="name" data-idx="${i}" value="${esc(r.name)}" style="min-width:110px" /></td>
                    <td><input class="input" aria-label="Contractor ${i + 1} role" data-r-field="role" data-idx="${i}" value="${esc(r.role)}" style="min-width:110px" /></td>
                    <td><input class="input mono" aria-label="Contractor ${i + 1} AnomaPay PayAddress" data-r-field="payAddress" data-idx="${i}" value="${esc(r.payAddress)}" style="min-width:170px;font-size:12px" /></td>
                    <td><input class="input num" aria-label="Contractor ${i + 1} amount (${state.tokenKey})" data-r-field="amount" data-idx="${i}" value="${esc(r.amount)}" style="min-width:96px" /></td>
                    <td><button class="btn btn-sm" data-del-idx="${i}" type="button">Del</button></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
          ${state.errorMsg ? `<p class="badge badge-err" style="margin-top:12px">${esc(state.errorMsg)}</p>` : ''}
        </div>
      </div>

      <div class="col-5">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Compiled Shielded Slips</h2>
              <p class="panel-sub">${batch ? `Batch ${batch.batchId} · Total ${batch.totalAmountFormatted} ${batch.token.symbol}` : 'Click Compile ARM Batch'}</p>
            </div>
            ${
              batch
                ? `<button class="btn btn-sm" id="btn-export-batch" type="button">Export JSON</button>`
                : ''
            }
          </div>

          ${
            batch
              ? `
            <div class="kv-list" style="margin-bottom:14px">
              <div class="kv-item">
                <div class="kv-head">
                  <span class="kv-k">ARM Token LabelRef (BSC ${batch.token.symbol})</span>
                  <span class="badge badge-ok">VERIFIED</span>
                </div>
                <div class="kv-v">${batch.labelRef}</div>
              </div>
              <div class="kv-item">
                <div class="kv-head">
                  <span class="kv-k">Batch Anchor Digest</span>
                  <span class="kv-k mono">${batch.recipientCount} slips</span>
                </div>
                <div class="kv-v">${batch.batchAnchorHash}</div>
              </div>
            </div>

            ${batch.slips
              .map(
                (s, idx) => `
              <div class="slip-card">
                <div class="slip-head">
                  <div>
                    <strong>${esc(s.name)}</strong>
                    <span style="color:var(--ink-secondary);font-size:12px"> · ${esc(s.role)}</span>
                  </div>
                  <span class="badge badge-ok mono">${s.amount} ${s.tokenSymbol}</span>
                </div>
                <div class="kv-k">ActionTree Root (Permit2 Witness)</div>
                <div class="code-box" style="margin:4px 0 8px">${s.actionTreeRoot}</div>
                <div class="kv-k">Shielded Resource Commitment</div>
                <div class="code-box" style="margin:4px 0 8px">${s.createdCommitment}</div>
                <div class="btn-row">
                  <button class="btn btn-sm" data-copy-permit2="${idx}" type="button">Copy Permit2 EIP-712</button>
                  <button class="btn btn-sm" data-decrypt-slip="${idx}" type="button">Decrypt AES-GCM Slip</button>
                </div>
                ${
                  state.decryptedSlipIndex === idx && state.decryptedSlipData
                    ? `<div class="code-box" style="margin-top:8px;border-color:var(--status-ok)"><strong>Decrypted via SDK decryptJson():</strong><br/>${esc(JSON.stringify(state.decryptedSlipData, null, 2))}</div>`
                    : ''
                }
              </div>
            `
              )
              .join('')}
          `
              : '<p style="color:var(--ink-secondary)">No batch compiled yet.</p>'
          }
        </div>
      </div>
    </div>
  `;
}

function renderKeyringTab() {
  const kr = state.employerKeyring;
  const insp = state.inspectorResult;
  return `
    <div class="grid-12">
      <div class="col-7">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">AnomaPay 4-Keypair Keyring Studio</h2>
              <p class="panel-sub">Derive a real Rust-WASM UserKeyring (authority, nullifier, encryption, discovery) locally in browser memory.</p>
            </div>
            <span class="badge badge-ok">Mode: ${kr?.mode || 'ready'}</span>
          </div>

          <div class="form-row-2">
            <div class="field">
              <label for="inp-passphrase">Optional Deterministic Seed Passphrase</label>
              <input id="inp-passphrase" class="input" placeholder="e.g. dao-treasury-2026-q4" />
            </div>
            <div class="field" style="display:flex;align-items:flex-end;gap:8px">
              <button class="btn btn-primary" id="btn-derive-kr" type="button">Derive Deterministic</button>
              <button class="btn" id="btn-random-kr" type="button">New Random Keyring</button>
            </div>
          </div>

          ${
            kr
              ? `
            <div class="field">
              <label>Shareable AnomaPay PayAddress (${kr.payAddressLength} chars)</label>
              <div class="code-box">${kr.payAddress}</div>
              <div class="btn-row" style="margin-top:8px">
                <button class="btn btn-sm" id="btn-copy-payaddr" type="button">Copy PayAddress</button>
                <button class="btn btn-sm" id="btn-download-kr" type="button">Export Keyring JSON</button>
              </div>
            </div>

            <div class="kv-list">
              <div class="kv-item">
                <div class="kv-head"><span class="kv-k">1. Authority Public Key (secp256k1 · signs ActionTree)</span><span class="badge">33 bytes</span></div>
                <div class="kv-v">${kr.publicKeys.authorityPublicKey}</div>
              </div>
              <div class="kv-item">
                <div class="kv-head"><span class="kv-k">2. Nullifier Key Commitment (SHA-256 of nk)</span><span class="badge">32 bytes</span></div>
                <div class="kv-v">${kr.publicKeys.nullifierKeyCommitment}</div>
              </div>
              <div class="kv-item">
                <div class="kv-head"><span class="kv-k">3. Encryption Public Key (decrypts incoming resources)</span><span class="badge">33 bytes</span></div>
                <div class="kv-v">${kr.publicKeys.encryptionPublicKey}</div>
              </div>
              <div class="kv-item">
                <div class="kv-head"><span class="kv-k">4. Discovery Public Key (Indexer routing tag)</span><span class="badge">33 bytes</span></div>
                <div class="kv-v">${kr.publicKeys.discoveryPublicKey}</div>
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>

      <div class="col-5">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">PayAddress Validator &amp; Decoder</h2>
              <p class="panel-sub">Verify any contractor PayAddress with <code>isValidPayAddress()</code> before funding.</p>
            </div>
          </div>
          <div class="field">
            <label for="inp-inspect">Paste AnomaPay PayAddress</label>
            <textarea id="inp-inspect" class="textarea">${esc(state.inspectorInput)}</textarea>
          </div>
          <div class="btn-row" style="margin-bottom:14px">
            <button class="btn btn-primary btn-sm" id="btn-inspect-addr" type="button">Validate &amp; Decode</button>
          </div>
          ${
            insp
              ? insp.valid
                ? `
              <div class="badge badge-ok" style="margin-bottom:12px">VALID ANOMAPAY PAYADDRESS · ${insp.length} chars</div>
              <div class="kv-list">
                <div class="kv-item"><div class="kv-k">Authority PubKey (${insp.byteSizes.authority}B)</div><div class="kv-v">${insp.authorityPublicKey}</div></div>
                <div class="kv-item"><div class="kv-k">Nullifier Commitment (${insp.byteSizes.nullifierCommitment}B)</div><div class="kv-v">${insp.nullifierKeyCommitment}</div></div>
                <div class="kv-item"><div class="kv-k">Encryption PubKey (${insp.byteSizes.encryption}B)</div><div class="kv-v">${insp.encryptionPublicKey}</div></div>
                <div class="kv-item"><div class="kv-k">Discovery PubKey (${insp.byteSizes.discovery}B)</div><div class="kv-v">${insp.discoveryPublicKey}</div></div>
              </div>
            `
                : `<div class="badge badge-err">INVALID PAYADDRESS · ${esc(insp.error)}</div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

function renderClaimsTab() {
  const f = state.claimForm;
  const g = state.generatedClaim;
  const u = state.unpackedClaim;
  return `
    <div class="grid-12">
      <div class="col-7">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Create Zero-Server Shielded Claim Link</h2>
              <p class="panel-sub">Pay someone who has never set up an AnomaPay keyring. The ephemeral seed stays strictly inside the URL #fragment.</p>
            </div>
          </div>

          <div class="form-row-2">
            <div class="field">
              <label for="c-sender">Sender / Organization</label>
              <input id="c-sender" class="input" value="${esc(f.senderLabel)}" />
            </div>
            <div class="field">
              <label for="c-recip">Recipient Name</label>
              <input id="c-recip" class="input" value="${esc(f.recipientName)}" />
            </div>
          </div>
          <div class="form-row-3">
            <div class="field">
              <label for="c-memo">Private Memo</label>
              <input id="c-memo" class="input" value="${esc(f.memo)}" />
            </div>
            <div class="field">
              <label for="c-token">BSC Token</label>
              <select id="c-token" class="select">
                ${Object.keys(BSC_CONFIG.tokens)
                  .map((k) => `<option value="${k}" ${f.tokenKey === k ? 'selected' : ''}>${k}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label for="c-amount">Amount</label>
              <input id="c-amount" class="input num" value="${esc(f.amount)}" />
            </div>
          </div>
          <button class="btn btn-primary" id="btn-create-claim" type="button">Generate Shielded Claim Link</button>

          ${
            g
              ? `
            <div class="kv-list" style="margin-top:16px">
              <div class="kv-item">
                <div class="kv-head">
                  <span class="kv-k">Shareable #claim URL (fragment never hits HTTP servers)</span>
                  <span class="badge badge-ok">READY</span>
                </div>
                <div class="code-box" style="margin:6px 0 8px">${esc(g.claimUrl)}</div>
                <div class="btn-row">
                  <button class="btn btn-sm" id="btn-copy-claim" type="button">Copy Claim Link</button>
                  <button class="btn btn-sm" id="btn-test-unpack" type="button">Simulate Recipient Open</button>
                </div>
              </div>
              <div class="kv-item">
                <div class="kv-k">Ephemeral Recipient PayAddress</div>
                <div class="kv-v">${g.payAddress}</div>
              </div>
              <div class="kv-item">
                <div class="kv-k">ARM ActionTree Root</div>
                <div class="kv-v">${g.actionTreeRoot}</div>
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>

      <div class="col-5">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Claim Envelope Inspector</h2>
              <p class="panel-sub">Recipients open a #claim link to deterministically restore their AnomaPay keyring and verify the commitment.</p>
            </div>
          </div>
          ${
            u
              ? `
            <div class="badge badge-ok" style="margin-bottom:12px">CLAIM VERIFIED · ${esc(u.amount)} ${esc(u.token)}</div>
            <div class="kv-list">
              <div class="kv-item"><div class="kv-k">From / To</div><div class="kv-v">${esc(u.sender)} -> ${esc(u.recipient)}</div></div>
              <div class="kv-item"><div class="kv-k">Memo</div><div class="kv-v">${esc(u.memo)}</div></div>
              <div class="kv-item"><div class="kv-k">Restored PayAddress (deterministic match)</div><div class="kv-v">${u.restoredPayAddress}</div></div>
              <div class="kv-item"><div class="kv-k">ActionTree Root</div><div class="kv-v">${u.actionTreeRoot}</div></div>
            </div>
            <div class="btn-row" style="margin-top:12px">
              <button class="btn btn-primary btn-sm" id="btn-export-claim-kr" type="button">Download Restored Keyring</button>
            </div>
          `
              : `<p style="color:var(--ink-secondary)">Generate a claim link on the left and click <strong>Simulate Recipient Open</strong> to test deterministic AnomaPay keyring recovery.</p>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderLiveTab() {
  const bsc = state.bscLive;
  const sampleSlip = state.payrollBatch?.slips?.[0];
  const diffRows = sampleSlip ? buildPrivacyDiff(sampleSlip) : [];
  return `
    <div class="grid-12">
      <div class="col-7">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Public BSC Payroll vs. AnomaPay Shielded Slip</h2>
              <p class="panel-sub">Exact field-by-field comparison using the first compiled contractor slip in your active batch.</p>
            </div>
            <span class="badge badge-ok">0 Plaintext Amounts On-Chain</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data Surface</th>
                  <th>Standard Public BSC ERC-20</th>
                  <th>ShieldSlip (AnomaPay ARM)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${diffRows
                  .map(
                    (row) => `
                  <tr>
                    <td><strong>${esc(row.field)}</strong></td>
                    <td style="color:var(--status-err)">${esc(row.publicBsc)}</td>
                    <td class="mono" style="font-size:12px">${esc(row.anomaPay)}</td>
                    <td><span class="badge badge-ok">${row.status}</span></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="col-5">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Live BNB Smart Chain Mainnet Verification</h2>
              <p class="panel-sub">Real JSON-RPC <code>eth_getCode</code> checks against BSC Mainnet (Chain ID 56).</p>
            </div>
            <button class="btn btn-sm" id="btn-reprobe-bsc" type="button">${state.bscLoading ? 'Probing...' : 'Re-verify RPC'}</button>
          </div>
          ${
            bsc?.ok
              ? `
            <div class="kv-list" style="margin-bottom:12px">
              <div class="kv-item">
                <div class="kv-head"><span class="kv-k">BSC Testnet Anchor (Chain #97)</span><span class="badge badge-ok">Sourcify Verified</span></div>
                <div class="kv-v mono" style="font-size:12px">
                  <a href="https://testnet.bscscan.com/address/0xc158EAA9281756B164737549d4112CFD307D574c" target="_blank" rel="noreferrer">0xc158EAA9281756B164737549d4112CFD307D574c</a> ·
                  <a href="https://testnet.bscscan.com/tx/0xa8816acbf0c281b9cea38c0a72e221e6cc72aeba59173d43f35077b013f511dd" target="_blank" rel="noreferrer">Anchor Tx</a> ·
                  <a href="https://testnet.bscscan.com/tx/0xafccfa1312142bbe948a26fedec0c3281b3b7444db94770ec4048c82d8370efa" target="_blank" rel="noreferrer">Revoke Tx</a>
                </div>
              </div>
              <div class="kv-item">
                <div class="kv-head"><span class="kv-k">Connected RPC</span><span class="badge badge-ok">200 OK</span></div>
                <div class="kv-v">${esc(bsc.rpcUrl)}</div>
              </div>
              <div class="kv-item">
                <div class="kv-head"><span class="kv-k">Block Height / Gas Price</span><span class="kv-k mono">${bsc.gasPriceGwei} Gwei</span></div>
                <div class="kv-v">Chain #${bsc.chainId} · Block #${bsc.blockNumber.toLocaleString()}</div>
              </div>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr><th>Contract</th><th>Address</th><th style="text-align:right">Bytecode</th></tr>
                </thead>
                <tbody>
                  ${bsc.contracts
                    .map(
                      (c) => `
                    <tr>
                      <td><strong>${esc(c.label)}</strong></td>
                      <td class="mono" style="font-size:12px"><a href="${BSC_CONFIG.explorerUrl}/address/${c.address}" target="_blank" rel="noreferrer">${shortHex(c.address, 8, 6)}</a></td>
                      <td class="num">${c.bytecodeBytes.toLocaleString()} B</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
              : `<p class="badge badge-warn">${state.bscLoading ? 'Querying BNB Smart Chain...' : esc(bsc?.error || 'RPC not yet probed')}</p>`
          }
        </div>
      </div>
    </div>
  `;
}

function render() {
  const root = document.getElementById('app');
  document.documentElement.setAttribute('data-theme', state.theme);

  if (!state.ready && !state.errorMsg) {
    root.innerHTML = `<div class="wrap" style="padding-top:48px"><p class="mono">Initializing AnomaPay Rust-WASM Resource Machine...</p></div>`;
    return;
  }

  let bodyHtml = '';
  if (state.activeTab === 'payroll') bodyHtml = renderPayrollTab();
  else if (state.activeTab === 'keyring') bodyHtml = renderKeyringTab();
  else if (state.activeTab === 'claims') bodyHtml = renderClaimsTab();
  else bodyHtml = renderLiveTab();

  root.innerHTML = `
    ${renderTopbar()}
    <main class="wrap">
      ${renderHero()}
      ${renderTabs()}
      ${bodyHtml}
      <footer class="footer">
        <div>ShieldSlip · Built on <strong>@anomaorg/anoma-app-sdk@2.0.1</strong> (Rust-WASM ARM) for BNB Smart Chain (Chain ID 56).</div>
        <div>
          <a href="https://docs.anoma.net/anoma-pay-introduction" target="_blank" rel="noreferrer">AnomaPay Docs</a> ·
          <a href="https://bscscan.com/address/0x000000000022D473030F116dDEE9F6B43aC78BA3" target="_blank" rel="noreferrer">BSC Permit2</a>
        </div>
      </footer>
    </main>
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btn-theme')?.addEventListener('click', () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    render();
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.getAttribute('data-tab');
      render();
    });
  });

  // Payroll tab bindings
  document.getElementById('inp-employer')?.addEventListener('input', (e) => {
    state.employerEvmAddress = e.target.value.trim();
  });
  document.getElementById('inp-period')?.addEventListener('input', (e) => {
    state.periodLabel = e.target.value;
  });
  document.getElementById('sel-token')?.addEventListener('change', (e) => {
    state.tokenKey = e.target.value;
    compilePayroll();
  });

  document.querySelectorAll('[data-r-field]').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const idx = Number(inp.getAttribute('data-idx'));
      const field = inp.getAttribute('data-r-field');
      state.recipients[idx][field] = e.target.value;
    });
  });

  document.querySelectorAll('[data-del-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-del-idx'));
      if (state.recipients.length <= 1) {
        showToast('Keep at least 1 contractor row');
        return;
      }
      state.recipients.splice(idx, 1);
      compilePayroll();
    });
  });

  document.getElementById('btn-add-recipient')?.addEventListener('click', async () => {
    const fresh = await generateKeyring();
    state.recipients.push({
      name: `Contractor #${state.recipients.length + 1}`,
      role: 'Contributor',
      payAddress: fresh.payAddress,
      amount: '1200.00',
    });
    render();
  });

  document.getElementById('btn-compile-payroll')?.addEventListener('click', compilePayroll);

  document.getElementById('btn-export-batch')?.addEventListener('click', () => {
    if (state.payrollBatch) {
      downloadJson(`shieldslip-${state.payrollBatch.batchId}.json`, state.payrollBatch);
    }
  });

  document.querySelectorAll('[data-copy-permit2]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-copy-permit2'));
      const slip = state.payrollBatch?.slips?.[idx];
      if (slip) copyText(JSON.stringify(slip.permit2TypedData, null, 2), 'Permit2 EIP-712 payload');
    });
  });

  document.querySelectorAll('[data-decrypt-slip]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.getAttribute('data-decrypt-slip'));
      const slip = state.payrollBatch?.slips?.[idx];
      if (!slip) return;
      state.decryptedSlipData = await decryptPaySlip(slip.encryptedSlipCiphertext, slip.slipDecryptionKeyHex);
      state.decryptedSlipIndex = idx;
      showToast('Decrypted slip via AnomaPay SDK');
      render();
    });
  });

  // Keyring tab bindings
  document.getElementById('btn-derive-kr')?.addEventListener('click', async () => {
    const pass = document.getElementById('inp-passphrase')?.value || 'shieldslip-custom-seed';
    state.employerKeyring = await generateKeyring(pass);
    showToast('Derived deterministic 4-keypair AnomaPay keyring');
    render();
  });

  document.getElementById('btn-random-kr')?.addEventListener('click', async () => {
    state.employerKeyring = await generateKeyring();
    showToast('Generated random 4-keypair AnomaPay keyring');
    render();
  });

  document.getElementById('btn-copy-payaddr')?.addEventListener('click', () => {
    if (state.employerKeyring) copyText(state.employerKeyring.payAddress, 'PayAddress');
  });

  document.getElementById('btn-download-kr')?.addEventListener('click', () => {
    if (state.employerKeyring) {
      downloadJson('anomapay-keyring.json', JSON.parse(state.employerKeyring.serializedJson));
    }
  });

  document.getElementById('btn-inspect-addr')?.addEventListener('click', async () => {
    const raw = document.getElementById('inp-inspect')?.value || '';
    state.inspectorInput = raw;
    state.inspectorResult = await inspectPayAddress(raw);
    render();
  });

  // Claims tab bindings
  ['c-sender', 'c-recip', 'c-memo', 'c-amount'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      const map = {
        'c-sender': 'senderLabel',
        'c-recip': 'recipientName',
        'c-memo': 'memo',
        'c-amount': 'amount',
      };
      state.claimForm[map[id]] = e.target.value;
    });
  });
  document.getElementById('c-token')?.addEventListener('change', (e) => {
    state.claimForm.tokenKey = e.target.value;
  });

  document.getElementById('btn-create-claim')?.addEventListener('click', async () => {
    try {
      state.generatedClaim = await createClaimLink({
        ...state.claimForm,
        baseUrl: window.location.href.split('#')[0],
      });
      showToast('Shielded #claim link generated');
      render();
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('btn-copy-claim')?.addEventListener('click', () => {
    if (state.generatedClaim) copyText(state.generatedClaim.claimUrl, 'Claim link');
  });

  document.getElementById('btn-test-unpack')?.addEventListener('click', async () => {
    if (!state.generatedClaim) return;
    state.unpackedClaim = await unpackClaimFragment(state.generatedClaim.claimUrl);
    showToast('Recipient keyring restored from #claim fragment');
    render();
  });

  document.getElementById('btn-export-claim-kr')?.addEventListener('click', () => {
    if (state.unpackedClaim) {
      downloadJson('claimed-anomapay-keyring.json', JSON.parse(state.unpackedClaim.serializedKeyringJson));
    }
  });

  // Live tab bindings
  document.getElementById('btn-reprobe-bsc')?.addEventListener('click', refreshBscStatus);
}

boot();
