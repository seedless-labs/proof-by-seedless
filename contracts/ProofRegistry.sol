// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title proof by seedless: company signed pay records, checked with X Layer's post-quantum precompile
/// @notice Only hashes are stored. Names, amounts and months never touch the chain.
contract ProofRegistry {
    /// X Layer's ML-DSA-65 (FIPS 204) check. Input: public key, signature, message. Output: one 32 byte word, 1 if valid.
    address public constant ML_DSA_65 = 0x786C617965720000000000000000000000000100;
    uint256 public constant PUBLIC_KEY_LENGTH = 1952;
    uint256 public constant SIGNATURE_LENGTH = 3309;

    bytes32 public constant SIGN = keccak256("proof by seedless: sign pay record v1");
    bytes32 public constant REVOKE = keccak256("proof by seedless: revoke pay record v1");

    struct Record {
        uint64 signedAt;
        uint64 revokedAt;
    }

    /// root of the pay record => hash of the company key => when it was signed and revoked.
    /// Both are in the key, so signing someone else's root first cannot block the real company.
    mapping(bytes32 root => mapping(bytes32 companyKey => Record)) public records;

    event Signed(bytes32 indexed root, bytes32 indexed companyKey);
    event Revoked(bytes32 indexed root, bytes32 indexed companyKey);

    error WrongLength();
    error InvalidSignature();
    error AlreadySigned();
    error NotSigned();
    error AlreadyRevoked();

    /// Anyone may send the transaction and pay the fee. Only the company key can make it pass.
    function sign(bytes32 root, bytes calldata publicKey, bytes calldata signature) external {
        bytes32 companyKey = keccak256(publicKey);
        Record storage r = records[root][companyKey];
        if (r.signedAt != 0) revert AlreadySigned();
        _check(publicKey, signature, message(SIGN, root));
        r.signedAt = uint64(block.timestamp);
        emit Signed(root, companyKey);
    }

    /// A company can take back a record it signed by mistake. The history stays visible.
    function revoke(bytes32 root, bytes calldata publicKey, bytes calldata signature) external {
        bytes32 companyKey = keccak256(publicKey);
        Record storage r = records[root][companyKey];
        if (r.signedAt == 0) revert NotSigned();
        if (r.revokedAt != 0) revert AlreadyRevoked();
        _check(publicKey, signature, message(REVOKE, root));
        r.revokedAt = uint64(block.timestamp);
        emit Revoked(root, companyKey);
    }

    function isValid(bytes32 root, bytes32 companyKey) external view returns (bool) {
        Record storage r = records[root][companyKey];
        return r.signedAt != 0 && r.revokedAt == 0;
    }

    /// The exact 32 bytes a company signs. Tied to this action, chain and contract, so a signature works nowhere else.
    function message(bytes32 action, bytes32 root) public view returns (bytes32) {
        return keccak256(abi.encode(action, block.chainid, address(this), root));
    }

    function _check(bytes calldata publicKey, bytes calldata signature, bytes32 m) private view {
        if (publicKey.length != PUBLIC_KEY_LENGTH || signature.length != SIGNATURE_LENGTH) revert WrongLength();
        (bool ok, bytes memory out) = ML_DSA_65.staticcall(abi.encodePacked(publicKey, signature, m));
        if (!ok || out.length != 32 || abi.decode(out, (uint256)) != 1) revert InvalidSignature();
    }
}
