// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {PostQuantum} from "./PostQuantum.sol";
import {ProofRegistry} from "./ProofRegistry.sol";

/// @title payday by seedless: pay goes out only when the company's post-quantum key signs the exact list
/// @notice There is no owner and no admin. Seedless cannot move, pause or change anything here. Not audited.
contract Payday is PostQuantum {
    bytes32 public constant PAY = keccak256("proof by seedless: payday v1");
    /// After a key is retired, its backup must wait this long before it can move the money.
    uint256 public constant BACKUP_WAIT = 7 days;

    ProofRegistry public immutable registry;
    mapping(bytes32 companyKey => mapping(address token => uint256)) public balanceOf;
    mapping(bytes32 companyKey => uint256) public nonceOf;

    event Deposited(bytes32 indexed companyKey, address indexed token, address from, uint256 amount);
    event Paid(bytes32 indexed companyKey, address indexed token, address indexed worker, uint256 amount, uint256 payday);

    error NotAllowed();
    error Expired();
    error BadList();
    error NotEnough();
    error TransferFailed();
    error Busy();

    uint256 private lock = 1;
    modifier once() {
        if (lock != 1) revert Busy();
        lock = 2;
        _;
        lock = 1;
    }

    constructor(ProofRegistry r) {
        registry = r;
    }

    /// Only what really arrived is counted.
    function deposit(bytes32 companyKey, address token, uint256 amount) external once {
        uint256 before = _held(token);
        _call(token, abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, address(this), amount));
        uint256 got = _held(token) - before;
        balanceOf[companyKey][token] += got;
        emit Deposited(companyKey, token, msg.sender, got);
    }

    /// Pays everyone on the signed list, or no one. Paying the company's own wallet is how money comes back out.
    function pay(
        bytes32 companyKey,
        address token,
        address[] calldata workers,
        uint256[] calldata amounts,
        uint256 deadline,
        bytes calldata publicKey,
        bytes calldata signature
    ) external once {
        if (block.timestamp > deadline) revert Expired();
        if (workers.length == 0 || workers.length != amounts.length) revert BadList();
        uint256 retired = registry.retiredAt(companyKey);
        bytes32 signer = retired == 0 ? companyKey : registry.backupOf(companyKey);
        if (keccak256(publicKey) != signer || (retired != 0 && block.timestamp < retired + BACKUP_WAIT)) revert NotAllowed();
        uint256 payday = nonceOf[companyKey]++;
        _verify(publicKey, signature, message(PAY, companyKey, listHash(token, workers, amounts, deadline, payday)));
        uint256 total;
        for (uint256 i; i < amounts.length; ++i) total += amounts[i];
        if (total > balanceOf[companyKey][token]) revert NotEnough();
        balanceOf[companyKey][token] -= total;
        for (uint256 i; i < workers.length; ++i) {
            if (workers[i] == address(0)) revert BadList();
            _call(token, abi.encodeWithSignature("transfer(address,uint256)", workers[i], amounts[i]));
            emit Paid(companyKey, token, workers[i], amounts[i], payday);
        }
    }

    function listHash(address token, address[] calldata workers, uint256[] calldata amounts, uint256 deadline, uint256 payday)
        public pure returns (bytes32)
    {
        return keccak256(abi.encode(token, workers, amounts, deadline, payday));
    }

    function _held(address token) private view returns (uint256) {
        (bool ok, bytes memory out) = token.staticcall(abi.encodeWithSignature("balanceOf(address)", address(this)));
        if (!ok || out.length != 32) revert TransferFailed();
        return abi.decode(out, (uint256));
    }

    /// Some tokens return nothing on success, others return true.
    function _call(address token, bytes memory data) private {
        (bool ok, bytes memory out) = token.call(data);
        if (!ok || token.code.length == 0 || (out.length != 0 && !abi.decode(out, (bool)))) revert TransferFailed();
    }
}
