# ShieldSlip — Private Contractor Payroll & Claim Links on BNB Chain

ShieldSlip is a client-side privacy workbench for remote teams, DAOs, and freelancers paying contributors on BNB Smart Chain (Chain ID 56). It compiles real Anoma Resource Machine (ARM) shielded commitments, `ActionTree` roots, Permit2 witness payloads, and AES-GCM encrypted pay slips directly in the browser using `@anomaorg/anoma-app-sdk@2.0.1` (Rust-WASM).

- **Live App:** https://nguyenhuuthang1206-byte.github.io/shieldslip-anomapay/
- **Demo Video (1080p, narrated walkthrough):** [`docs/demo-1080p.mp4`](docs/demo-1080p.mp4) (90s, 1080p live Rust-WASM ARM payroll + Keyring + `#claim=` + BSC Mainnet RPC walkthrough with local Kokoro TTS narration) · YouTube mirror: https://youtu.be/U6uf1MYjJb0
- **HackQuest Submission:** https://www.hackquest.io/projects/ShieldSlip
- **Hackathon:** BNB Privacy Hackathon — AnomaPay Track (*Onchain Privacy Made Easy*)
- **Network:** BNB Smart Chain Mainnet (`chainId: 56`) + BSC Testnet (`chainId: 97`) verified anchor [`0xc158EAA9281756B164737549d4112CFD307D574c`](https://testnet.bscscan.com/address/0xc158EAA9281756B164737549d4112CFD307D574c) ([Sourcify Exact Match](https://repo.sourcify.dev/97/0xc158EAA9281756B164737549d4112CFD307D574c))

## Why This Exists

Standard ERC-20 payroll on BNB Smart Chain leaks every contractor salary, payout cadence, and treasury balance on BscScan. Once a contractor shares their `0x` address, anyone can inspect their entire payment history and infer team compensation bands.

ShieldSlip keeps payroll private without requiring contractors to install extensions or understand zero-knowledge circuits:

1. **4-Keypair AnomaPay Keyring Studio:** Generates random or passphrase-deterministic `UserKeyring` bundles (`authorityKeyPair`, `nullifierKeyPair`, `encryptionKeyPair`, `discoveryKeyPair`) in browser memory via Rust-WASM, outputs the 184-character `PayAddress`, and validates/decodes any recipient `PayAddress` before funding.
2. **Batch Shielded Payroll Compiler:** Takes a contractor sheet (USDT, USDC, or WBNB on BSC) and runs `TransferBuilder.client.createMintResources()` per recipient to compute the real ARM `ActionTree` Merkle root, resource `commitment()`, `nullifier()`, `authorizeActions()` secp256k1 signature, and EIP-712 `PermitWitnessTransferFrom` payload bound to BSC Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`). Each slip's role, cycle, and amount memo is encrypted with SDK `encryptJson()`.
3. **Zero-Server Private Claim Links (`#claim=`):** Lets a payer fund a contributor who does not have an AnomaPay address yet. ShieldSlip generates an ephemeral 32-byte seed, derives its deterministic `UserKeyring`, computes its ARM commitment, and packs the envelope strictly inside the URL hash fragment (`#claim=...`) so no server ever sees the seed.
4. **Live BSC Mainnet Verification & Privacy Diff:** Queries public BNB Smart Chain JSON-RPC (`eth_chainId`, `eth_blockNumber`, `eth_gasPrice`, `eth_getCode`) to verify live deployed bytecode for Permit2 (`9,152 B`), BSC-USD/USDT (`4,413 B`), Binance-Peg USDC (`1,596 B`), and WBNB, paired with a side-by-side field diff comparing public BSC ERC-20 transfers against AnomaPay shielded resources.

## Architecture

```text
Browser / Node 22+
  └── src/engine/anomaEngine.js (pure logic, zero DOM coupling)
        ├── @anomaorg/anoma-app-sdk@2.0.1 (Rust-WASM ARM bindings)
        │     ├── initSdk() + TransferBuilder.init(LEGACY_TRANSFER_LOGIC_REF)
        │     ├── createUserKeyring() / createUserKeyringFromIkm()
        │     ├── getPayAddressFromKeyring() / isValidPayAddress() / decodePayAddress()
        │     ├── calculateLabelRef() + createMintResources() + ActionTree.root()
        │     ├── Resource.commitment() / Resource.nullifier() / authorizeActions()
        │     └── encryptJson() / decryptJson() (AES-GCM pay slips)
        └── BNB Smart Chain Public RPC (chainId 56)
              └── eth_chainId / eth_blockNumber / eth_gasPrice / eth_getCode
```

## Quick Start & Tests

Requires Node.js 22+.

```bash
npm install
npm test        # Runs 6 unit + live BSC Mainnet RPC integration tests
npm run dev     # Starts local Vite dev server
npm run build   # Builds static production bundle into docs/
```

### Verification Summary (`npm test`)

- Rust-WASM `initSdk()` and `LEGACY_TRANSFER_LOGIC_REF` check
- Random and deterministic 4-keypair `UserKeyring` + `PayAddress` decode & invalid-input rejection
- Multi-recipient Shielded Payroll batch (`ActionTree` root, commitment, nullifier, Permit2 witness, AES-GCM `encryptJson`/`decryptJson` roundtrip)
- Ephemeral `#claim=` link generation and deterministic `PayAddress` recovery
- Live BNB Smart Chain Mainnet RPC verification (`chainId: 56`, live block height, Permit2/USDT/USDC/WBNB bytecode > 0)

## Real vs. Simulated Scope & Threat Model

See [THREAT_MODEL.md](THREAT_MODEL.md) for privacy boundaries, `#claim=` URL-fragment isolation, and on-chain claim revocation.

| Component | Status | Verification |
| --- | --- | --- |
| `@anomaorg/anoma-app-sdk@2.0.1` Rust-WASM (`UserKeyring`, `ActionTree`, `commitment`, `nullifier`, `authorizeActions`, AES-GCM `encryptJson`) | **Real SDK (local WASM)** | `tests/anomaEngine.test.js` |
| Live BSC Mainnet (`chainId 56`) Permit2 / USDT / USDC / WBNB bytecode verifier | **Live RPC** | `eth_getCode` in `tests/anomaEngine.test.js` |
| `contracts/ShieldSlipReceiptAnchor.sol` (ARM `ActionTree` root anchor & claim revocation) | **Live & Verified on BSC Testnet** (`solc 0.8.24`, `exact_match` on Sourcify) | [`0xc158EAA9...574c`](https://testnet.bscscan.com/address/0xc158EAA9281756B164737549d4112CFD307D574c) ([Deploy Tx](https://testnet.bscscan.com/tx/0x463783c5c37ce1d3a387cb8f2c80a8653ce46ae25e5ef0e7340999f903e2f1c3), Block `#149,881,327`, [`deployments/bsc-testnet.json`](deployments/bsc-testnet.json)) |
| BSC Testnet (`chainId 97`) E2E flow (`anchorPayrollBatch`, `verifyActionTreeRoot`, `revokeClaimLink`, 2 negative checks) | **Live On-Chain** | [Anchor Tx](https://testnet.bscscan.com/tx/0xa8816acbf0c281b9cea38c0a72e221e6cc72aeba59173d43f35077b013f511dd) (Block `#149,881,341`), [Revoke Claim Tx](https://testnet.bscscan.com/tx/0xafccfa1312142bbe948a26fedec0c3281b3b7444db94770ec4048c82d8370efa) |
| Heliax hosted AnomaPay prover submission | **External partner boundary** | Produces spec-compliant ARM roots & Permit2 witness payloads ready for submission |

## License

MIT
