# ShieldSlip — Threat Model & Privacy Boundaries

## 1. Exposure Matrix: Public ERC-20 Payroll vs. ShieldSlip (AnomaPay ARM + Anchor)

| Data Item | Standard BSC ERC-20 Payroll | ShieldSlip (AnomaPay Rust-WASM + `ShieldSlipReceiptAnchor.sol`) |
|---|---|---|
| Contractor wallet ↔ Salary amount | **Public** on BscScan | **Shielded** inside Anoma Resource Machine (ARM) commitments |
| Pay slip role, cycle & memo | Plaintext off-chain or leaked | **AES-GCM encrypted** via SDK `encryptJson()` / `decryptJson()` |
| Ephemeral claim link secret (`#claim=`) | N/A | **Strictly in URL hash fragment** (`#claim=...`) — never transmitted in HTTP requests or server logs |
| On-chain audit trail | Full salary graph exposed | **Opaque hashes only** (`actionTreeRoot`, `encryptedSlipDigest`, `claimHash`) on BSC Testnet |

## 2. Attack Vectors & Mitigations

1. **Server / Proxy Leakage of `#claim=` Seeds:**
   - *Risk:* Query parameters (`?claim=...`) leak into HTTP access logs, CDN analytics, and `Referer` headers.
   - *Mitigation:* Ephemeral 32-byte seeds are strictly encoded in the URL hash fragment (`#claim=...`), parsed exclusively client-side in browser memory.
2. **Stolen or Mistakenly Sent Claim Link:**
   - *Risk:* Payer sends a `#claim=` link to the wrong chat before settlement.
   - *Mitigation:* `ShieldSlipReceiptAnchor.revokeClaimLink(claimHash)` and `revokePayrollBatch(batchId)` allow the payer (`msg.sender == b.payer`) to invalidate compromised commitments on-chain prior to proving/settlement.
3. **Zero-Root / Duplicate Batch Spoofing:**
   - *Risk:* Anchoring an empty `actionTreeRoot` or overwriting an existing `batchId`.
   - *Mitigation:* `anchorPayrollBatch` enforces non-zero `batchId`, `actionTreeRoot`, `encryptedSlipDigest`, `recipientCount > 0`, and immutable `BatchAlreadyExists` protection.
4. **Malformed Recipient `PayAddress`:**
   - *Risk:* Sending shielded funds to an invalid or truncated address.
   - *Mitigation:* Every recipient is validated via real Rust-WASM `isValidPayAddress()` and `decodePayAddress()` before `ActionTree` compilation.

## 3. Known Limitations & Honest Scope

- **Hosted Prover Boundary:** Submitting ARM proofs to Heliax's hosted AnomaPay prover requires partner backend credentials; ShieldSlip generates the complete, spec-compliant ARM `ActionTree` roots, `authorizeActions()` secp256k1 signatures, and BSC Permit2 EIP-712 witness payloads locally via `@anomaorg/anoma-app-sdk@2.0.1`.
- **BSC Testnet Deployment Status:** `ShieldSlipReceiptAnchor.sol` is deployed and verified (`exact_match` on Sourcify) on BSC Testnet (`chainId 97`) at [`0xc158EAA9281756B164737549d4112CFD307D574c`](https://testnet.bscscan.com/address/0xc158EAA9281756B164737549d4112CFD307D574c) (Block `#149,881,327`), with live on-chain E2E anchor ([`0xa8816a...511dd`](https://testnet.bscscan.com/tx/0xa8816acbf0c281b9cea38c0a72e221e6cc72aeba59173d43f35077b013f511dd)) and claim revocation ([`0xafccfa...370efa`](https://testnet.bscscan.com/tx/0xafccfa1312142bbe948a26fedec0c3281b3b7444db94770ec4048c82d8370efa)) proofs recorded in `deployments/bsc-testnet.json`.
