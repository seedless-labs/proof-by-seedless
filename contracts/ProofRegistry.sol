// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PostQuantum} from "./PostQuantum.sol";

/// @title proof by seedless: company signed pay records, checked with X Layer's post-quantum precompile
/// @notice Only hashes are stored. Names, amounts and months never touch the chain.
contract ProofRegistry is PostQuantum {
    bytes32 public constant SIGN = keccak256("proof by seedless: sign pay record v1");
    bytes32 public constant REVOKE = keccak256("proof by seedless: revoke pay record v1");
    bytes32 public constant RETIRE = keccak256("proof by seedless: retire company key v1");
    bytes32 public constant CHECK = keccak256("proof by seedless: payments and payer checked v1");

    struct Record {
        uint64 signedAt;
        uint64 revokedAt;
    }

    /// Hash of the key that says "we found these payments and the wallet that paid them approved this company key".
    /// It can never sign for a company: a record needs the company's own signature first.
    bytes32 public immutable checker;

    /// root of the pay record => hash of the company key => when it was signed and revoked.
    /// Both are in the key, so signing someone else's root first cannot block the real company.
    mapping(bytes32 root => mapping(bytes32 companyKey => Record)) public records;
    /// The key a company keeps offline. It can take back records and retire a lost or stolen key, never sign new records.
    mapping(bytes32 companyKey => bytes32 backupKey) public backupOf;
    mapping(bytes32 companyKey => uint64) public retiredAt;
    /// root => the company key whose payments and paying wallet were checked.
    mapping(bytes32 root => bytes32 companyKey) public checkedKey;

    event Signed(bytes32 indexed root, bytes32 indexed companyKey);
    event Revoked(bytes32 indexed root, bytes32 indexed companyKey);
    event Checked(bytes32 indexed root, bytes32 indexed companyKey);
    event BackupSet(bytes32 indexed companyKey, bytes32 indexed backupKey);
    event Retired(bytes32 indexed companyKey);

    error AlreadySigned();
    error NotSigned();
    error AlreadyRevoked();
    error AlreadyChecked();
    error KeyRetired();
    error WrongBackup();
    error NotAllowed();

    constructor(bytes32 checkerKey) {
        checker = checkerKey;
    }

    /// Anyone may send the transaction and pay the fee. Only the company key can make it pass.
    /// The backup is set by the first signature that names one, and can never be swapped after that.
    function sign(bytes32 root, bytes32 backupKey, bytes calldata publicKey, bytes calldata signature) external {
        bytes32 companyKey = keccak256(publicKey);
        if (retiredAt[companyKey] != 0) revert KeyRetired();
        Record storage r = records[root][companyKey];
        if (r.signedAt != 0) revert AlreadySigned();
        bytes32 current = backupOf[companyKey];
        if ((current != 0 && backupKey != current) || backupKey == companyKey) revert WrongBackup();
        _verify(publicKey, signature, message(SIGN, root, backupKey));
        if (current != backupKey) {
            backupOf[companyKey] = backupKey;
            emit BackupSet(companyKey, backupKey);
        }
        r.signedAt = uint64(block.timestamp);
        emit Signed(root, companyKey);
    }

    /// Records that the payments exist and the paying wallet approved this company key.
    function check(bytes32 root, bytes32 companyKey, bytes calldata publicKey, bytes calldata signature) external {
        if (keccak256(publicKey) != checker) revert NotAllowed();
        if (!_live(root, companyKey)) revert NotSigned();
        if (_live(root, checkedKey[root])) revert AlreadyChecked();
        _verify(publicKey, signature, message(CHECK, root, companyKey));
        checkedKey[root] = companyKey;
        emit Checked(root, companyKey);
    }

    /// The company, or its backup key, takes back a record signed by mistake or by a thief. The history stays visible.
    function revoke(bytes32 root, bytes32 companyKey, bytes calldata publicKey, bytes calldata signature) external {
        Record storage r = records[root][companyKey];
        if (r.signedAt == 0) revert NotSigned();
        if (r.revokedAt != 0) revert AlreadyRevoked();
        _onlyCompany(companyKey, publicKey);
        _verify(publicKey, signature, message(REVOKE, root, companyKey));
        r.revokedAt = uint64(block.timestamp);
        emit Revoked(root, companyKey);
    }

    /// Stops a lost or stolen key from ever signing again. Records it already signed stay valid until taken back.
    function retire(bytes32 companyKey, bytes calldata publicKey, bytes calldata signature) external {
        if (retiredAt[companyKey] != 0) revert KeyRetired();
        _onlyCompany(companyKey, publicKey);
        _verify(publicKey, signature, message(RETIRE, companyKey, 0));
        retiredAt[companyKey] = uint64(block.timestamp);
        emit Retired(companyKey);
    }

    /// The company key behind a signed, checked, not taken back record. Zero if there is none.
    function companyFor(bytes32 root) external view returns (bytes32 companyKey, uint64 signedAt) {
        companyKey = checkedKey[root];
        if (!_live(root, companyKey)) return (0, 0);
        signedAt = records[root][companyKey].signedAt;
    }

    function _live(bytes32 root, bytes32 companyKey) private view returns (bool) {
        Record storage r = records[root][companyKey];
        return r.signedAt != 0 && r.revokedAt == 0;
    }

    function _onlyCompany(bytes32 companyKey, bytes calldata publicKey) private view {
        bytes32 k = keccak256(publicKey);
        if (k != companyKey && k != backupOf[companyKey]) revert NotAllowed();
    }
}
