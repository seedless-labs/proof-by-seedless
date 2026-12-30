// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice ML-DSA-65 (FIPS 204) signatures through X Layer's precompile.
abstract contract PostQuantum {
    /// Input: public key, signature, message. Output: one 32 byte word, 1 if valid.
    address public constant ML_DSA_65 = 0x786C617965720000000000000000000000000100;
    uint256 public constant PUBLIC_KEY_LENGTH = 1952;
    uint256 public constant SIGNATURE_LENGTH = 3309;

    error WrongLength();
    error InvalidSignature();

    /// The exact 32 bytes a key signs. Tied to this action, chain and contract, so a signature works nowhere else.
    function message(bytes32 action, bytes32 a, bytes32 b) public view returns (bytes32) {
        return keccak256(abi.encode(action, block.chainid, address(this), a, b));
    }

    function _verify(bytes calldata publicKey, bytes calldata signature, bytes32 m) internal view {
        if (publicKey.length != PUBLIC_KEY_LENGTH || signature.length != SIGNATURE_LENGTH) revert WrongLength();
        (bool ok, bytes memory out) = ML_DSA_65.staticcall(abi.encodePacked(publicKey, signature, m));
        if (!ok || out.length != 32 || abi.decode(out, (uint256)) != 1) revert InvalidSignature();
    }
}
