// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ShieldSlipReceiptAnchor
 * @notice Minimal on-chain anchor for AnomaPay ARM payroll ActionTree roots and
 *         ephemeral #claim= link revocation on BNB Smart Chain.
 *         Zero recipient addresses, salaries, or PayAddresses are stored on-chain;
 *         only opaque ARM ActionTree roots and nullifier/claim hashes are recorded.
 */
contract ShieldSlipReceiptAnchor {
    struct PayrollBatch {
        address payer;
        bytes32 actionTreeRoot;
        bytes32 encryptedSlipDigest;
        uint16 recipientCount;
        uint64 anchoredAt;
        bool revoked;
    }

    mapping(bytes32 => PayrollBatch) public batches;
    mapping(bytes32 => bool) public revokedClaims;
    mapping(address => uint256) public payerBatchCount;

    event PayrollAnchored(
        bytes32 indexed batchId,
        address indexed payer,
        bytes32 actionTreeRoot,
        bytes32 encryptedSlipDigest,
        uint16 recipientCount,
        uint64 anchoredAt
    );

    event PayrollRevoked(bytes32 indexed batchId, address indexed payer, uint64 revokedAt);
    event ClaimLinkRevoked(bytes32 indexed claimHash, address indexed payer, uint64 revokedAt);

    error InvalidBatchId();
    error InvalidActionTreeRoot();
    error InvalidSlipDigest();
    error InvalidRecipientCount();
    error BatchAlreadyExists(bytes32 batchId);
    error BatchNotFound(bytes32 batchId);
    error BatchAlreadyRevoked(bytes32 batchId);
    error UnauthorizedPayer(address caller, address expected);
    error InvalidClaimHash();
    error ClaimAlreadyRevoked(bytes32 claimHash);

    function anchorPayrollBatch(
        bytes32 batchId,
        bytes32 actionTreeRoot,
        bytes32 encryptedSlipDigest,
        uint16 recipientCount
    ) external {
        if (batchId == bytes32(0)) revert InvalidBatchId();
        if (actionTreeRoot == bytes32(0)) revert InvalidActionTreeRoot();
        if (encryptedSlipDigest == bytes32(0)) revert InvalidSlipDigest();
        if (recipientCount == 0) revert InvalidRecipientCount();
        if (batches[batchId].anchoredAt != 0) revert BatchAlreadyExists(batchId);

        uint64 ts = uint64(block.timestamp);
        batches[batchId] = PayrollBatch({
            payer: msg.sender,
            actionTreeRoot: actionTreeRoot,
            encryptedSlipDigest: encryptedSlipDigest,
            recipientCount: recipientCount,
            anchoredAt: ts,
            revoked: false
        });

        unchecked {
            payerBatchCount[msg.sender] += 1;
        }

        emit PayrollAnchored(batchId, msg.sender, actionTreeRoot, encryptedSlipDigest, recipientCount, ts);
    }

    function revokePayrollBatch(bytes32 batchId) external {
        PayrollBatch storage b = batches[batchId];
        if (b.anchoredAt == 0) revert BatchNotFound(batchId);
        if (b.payer != msg.sender) revert UnauthorizedPayer(msg.sender, b.payer);
        if (b.revoked) revert BatchAlreadyRevoked(batchId);
        b.revoked = true;
        emit PayrollRevoked(batchId, msg.sender, uint64(block.timestamp));
    }

    function revokeClaimLink(bytes32 claimHash) external {
        if (claimHash == bytes32(0)) revert InvalidClaimHash();
        if (revokedClaims[claimHash]) revert ClaimAlreadyRevoked(claimHash);
        revokedClaims[claimHash] = true;
        emit ClaimLinkRevoked(claimHash, msg.sender, uint64(block.timestamp));
    }

    function verifyActionTreeRoot(bytes32 batchId, bytes32 expectedRoot) external view returns (bool) {
        PayrollBatch storage b = batches[batchId];
        if (b.anchoredAt == 0 || b.revoked) return false;
        return b.actionTreeRoot == expectedRoot;
    }

    function isClaimActive(bytes32 batchId, bytes32 claimHash) external view returns (bool) {
        PayrollBatch storage b = batches[batchId];
        if (b.anchoredAt == 0 || b.revoked) return false;
        return !revokedClaims[claimHash];
    }
}
