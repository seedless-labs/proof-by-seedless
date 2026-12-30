// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ProofRegistry} from "./ProofRegistry.sol";
import {Payday} from "./Payday.sol";

/// Never deployed. scripts/dry-run.mjs runs it through eth_call, so our contracts meet X Layer's real precompile for free.
contract Rehearsal {
    mapping(address => uint256) public balanceOf;
    ProofRegistry public registry;
    Payday public payday;

    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) { balanceOf[f] -= a; balanceOf[to] += a; return true; }

    /// sigs: sign, check, pay, revoke by backup
    function run(bytes32 root, bytes[3] calldata keys, bytes[4] calldata sigs, address[] calldata workers, uint256[] calldata amounts)
        external returns (string[6] memory out)
    {
        (bytes32 k, bytes32 b) = (keccak256(keys[0]), keccak256(keys[1]));
        registry = new ProofRegistry(keccak256(keys[2]));
        payday = new Payday(registry);
        out[0] = _try(address(registry), abi.encodeCall(ProofRegistry.sign, (keccak256("edited"), b, keys[0], sigs[0])));
        out[1] = _try(address(registry), abi.encodeCall(ProofRegistry.sign, (root, b, keys[0], sigs[0])));
        out[2] = _try(address(registry), abi.encodeCall(ProofRegistry.check, (root, k, keys[2], sigs[1])));
        balanceOf[address(this)] = 1000;
        payday.deposit(k, address(this), 1000);
        out[3] = _try(address(payday), abi.encodeCall(Payday.pay, (k, address(this), workers, amounts, type(uint256).max, keys[0], sigs[2])));
        if (balanceOf[workers[0]] != amounts[0]) out[3] = "not paid";
        out[4] = _try(address(payday), abi.encodeCall(Payday.pay, (k, address(this), workers, amounts, type(uint256).max, keys[0], sigs[2])));
        out[5] = _try(address(registry), abi.encodeCall(ProofRegistry.revoke, (root, k, keys[1], sigs[3])));
        (bytes32 left,) = registry.companyFor(root);
        if (left != 0) out[5] = "still valid";
    }

    function _try(address to, bytes memory data) private returns (string memory) {
        (bool ok, bytes memory err) = to.call(data);
        if (ok) return "accepted";
        return bytes4(err) == bytes4(keccak256("InvalidSignature()")) ? "refused" : "other error";
    }
}
