// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ProofRegistry} from "../contracts/ProofRegistry.sol";

interface Vm {
    function etch(address, bytes calldata) external;
    function mockCall(address, bytes calldata, bytes calldata) external;
    function expectRevert(bytes4) external;
    function warp(uint256) external;
    function chainId(uint256) external;
}

/// Answers 0 (not valid) to everything, like the real precompile does for a bad signature.
contract AlwaysInvalid {
    fallback(bytes calldata) external returns (bytes memory) {
        return abi.encode(uint256(0));
    }
}

/// The precompile only exists on X Layer, so these tests stand in for it.
/// The real check runs on mainnet: see scripts/sign.mjs and scripts/verify.mjs.
contract ProofRegistryTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    ProofRegistry reg;
    address pre;
    bytes pk = new bytes(1952);
    bytes other = new bytes(1952);
    bytes sig = new bytes(3309);
    bytes32 constant ROOT = keccak256("root");

    function setUp() public {
        reg = new ProofRegistry();
        pre = reg.ML_DSA_65();
        other[0] = 0x01;
        vm.etch(pre, address(new AlwaysInvalid()).code);
        vm.warp(1_800_000_000);
        _allow(pk, reg.message(reg.SIGN(), ROOT));
    }

    function _allow(bytes memory k, bytes32 m) internal {
        vm.mockCall(pre, abi.encodePacked(k, sig, m), abi.encode(uint256(1)));
    }

    function test_signs() public {
        reg.sign(ROOT, pk, sig);
        (uint64 at, uint64 gone) = reg.records(ROOT, keccak256(pk));
        require(at == 1_800_000_000 && gone == 0, "record");
        require(reg.isValid(ROOT, keccak256(pk)), "valid");
    }

    function test_editedRecordFails() public {
        vm.expectRevert(ProofRegistry.InvalidSignature.selector);
        reg.sign(keccak256("edited"), pk, sig);
    }

    function test_otherCompanyKeyFails() public {
        vm.expectRevert(ProofRegistry.InvalidSignature.selector);
        reg.sign(ROOT, other, sig);
    }

    function test_cannotSignTwice() public {
        reg.sign(ROOT, pk, sig);
        vm.expectRevert(ProofRegistry.AlreadySigned.selector);
        reg.sign(ROOT, pk, sig);
    }

    function test_strangerCannotBlockTheRealCompany() public {
        _allow(other, reg.message(reg.SIGN(), ROOT));
        reg.sign(ROOT, other, sig);
        reg.sign(ROOT, pk, sig);
        require(reg.isValid(ROOT, keccak256(pk)), "company blocked");
    }

    function test_signatureDoesNotWorkOnAnotherChainOrContract() public {
        ProofRegistry second = new ProofRegistry();
        vm.expectRevert(ProofRegistry.InvalidSignature.selector);
        second.sign(ROOT, pk, sig);
        vm.chainId(1);
        vm.expectRevert(ProofRegistry.InvalidSignature.selector);
        reg.sign(ROOT, pk, sig);
    }

    function test_signSignatureCannotRevoke() public {
        reg.sign(ROOT, pk, sig);
        vm.expectRevert(ProofRegistry.InvalidSignature.selector);
        reg.revoke(ROOT, pk, sig);
    }

    function test_revokes() public {
        reg.sign(ROOT, pk, sig);
        _allow(pk, reg.message(reg.REVOKE(), ROOT));
        reg.revoke(ROOT, pk, sig);
        require(!reg.isValid(ROOT, keccak256(pk)), "still valid");
        vm.expectRevert(ProofRegistry.AlreadyRevoked.selector);
        reg.revoke(ROOT, pk, sig);
        vm.expectRevert(ProofRegistry.AlreadySigned.selector);
        reg.sign(ROOT, pk, sig);
    }

    function test_cannotRevokeUnsigned() public {
        vm.expectRevert(ProofRegistry.NotSigned.selector);
        reg.revoke(ROOT, pk, sig);
    }

    function test_wrongLengthsFail() public {
        vm.expectRevert(ProofRegistry.WrongLength.selector);
        reg.sign(ROOT, new bytes(1951), sig);
        vm.expectRevert(ProofRegistry.WrongLength.selector);
        reg.sign(ROOT, pk, new bytes(3310));
    }

    function test_noPrecompileMeansNotValid() public {
        vm.etch(pre, "");
        vm.expectRevert(ProofRegistry.InvalidSignature.selector);
        reg.sign(keccak256("x"), pk, sig);
    }
}
