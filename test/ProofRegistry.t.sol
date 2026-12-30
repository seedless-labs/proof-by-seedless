// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ProofRegistry} from "../contracts/ProofRegistry.sol";
import {PostQuantum} from "../contracts/PostQuantum.sol";
import {Payday} from "../contracts/Payday.sol";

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

/// Behaves like USDT: no return value. Keeps `fee` of every transfer when set.
contract Token {
    mapping(address => uint256) public balanceOf;
    uint256 public fee;
    address public poke;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function setFee(uint256 f) external { fee = f; }
    function setPoke(address p) external { poke = p; }
    function transfer(address to, uint256 a) external { _move(msg.sender, to, a); }
    function transferFrom(address f, address to, uint256 a) external { _move(f, to, a); }
    function _move(address f, address to, uint256 a) private {
        if (poke != address(0)) Payday(poke).deposit(0, address(this), 0);
        balanceOf[f] -= a;
        balanceOf[to] += a - fee;
    }
}

/// The precompile only exists on X Layer, so these tests stand in for it.
/// The real check runs on mainnet: see scripts/dry-run.mjs, scripts/sign.mjs and scripts/verify.mjs.
abstract contract Base {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant T0 = 1_800_000_000;
    bytes32 constant ROOT = keccak256("root");
    ProofRegistry reg;
    address pre;
    bytes pk = _key(1);
    bytes other = _key(2);
    bytes backup = _key(3);
    bytes checker = _key(4);
    bytes sig = new bytes(3309);
    bytes32 K = keccak256(pk);
    bytes32 B = keccak256(backup);

    function _key(uint8 i) internal pure returns (bytes memory k) { k = new bytes(1952); k[0] = bytes1(i); }

    function setUp() public virtual {
        reg = new ProofRegistry(keccak256(checker));
        pre = reg.ML_DSA_65();
        vm.etch(pre, address(new AlwaysInvalid()).code);
        vm.warp(T0);
        _allow(pk, reg.message(reg.SIGN(), ROOT, B));
    }
    function _allow(bytes memory k, bytes32 m) internal {
        vm.mockCall(pre, abi.encodePacked(k, sig, m), abi.encode(uint256(1)));
    }
    function _signed() internal { reg.sign(ROOT, B, pk, sig); }
    function _retire(bytes memory by) internal {
        _allow(by, reg.message(reg.RETIRE(), K, 0));
        reg.retire(K, by, sig);
    }
}

contract ProofRegistryTest is Base {
    function _check() internal {
        _allow(checker, reg.message(reg.CHECK(), ROOT, K));
        reg.check(ROOT, K, checker, sig);
    }
    function _revoke(bytes memory by) internal {
        _allow(by, reg.message(reg.REVOKE(), ROOT, K));
        reg.revoke(ROOT, K, by, sig);
    }
    function _company() internal view returns (bytes32 k) { (k,) = reg.companyFor(ROOT); }

    function test_signsAndSetsBackup() public {
        _signed();
        (uint64 at, uint64 gone) = reg.records(ROOT, K);
        require(at == T0 && gone == 0 && reg.backupOf(K) == B, "record");
        require(_company() == 0, "not checked yet");
    }
    function test_checked() public {
        _signed(); _check();
        require(_company() == K, "company");
    }
    function test_checkerCannotVouchForAnUnsignedRecord() public {
        _allow(checker, reg.message(reg.CHECK(), ROOT, K));
        vm.expectRevert(ProofRegistry.NotSigned.selector);
        reg.check(ROOT, K, checker, sig);
    }
    function test_onlyTheCheckerChecks() public {
        _signed();
        vm.expectRevert(ProofRegistry.NotAllowed.selector);
        reg.check(ROOT, K, pk, sig);
    }
    function test_checkCannotBeMovedToAnotherCompany() public {
        _signed(); _check();
        _allow(other, reg.message(reg.SIGN(), ROOT, 0));
        reg.sign(ROOT, 0, other, sig);
        _allow(checker, reg.message(reg.CHECK(), ROOT, keccak256(other)));
        vm.expectRevert(ProofRegistry.AlreadyChecked.selector);
        reg.check(ROOT, keccak256(other), checker, sig);
    }
    function test_editedRecordFails() public {
        vm.expectRevert(PostQuantum.InvalidSignature.selector);
        reg.sign(keccak256("edited"), B, pk, sig);
    }
    function test_otherCompanyKeyFails() public {
        vm.expectRevert(PostQuantum.InvalidSignature.selector);
        reg.sign(ROOT, B, other, sig);
    }
    function test_relayerCannotSwapTheBackup() public {
        vm.expectRevert(PostQuantum.InvalidSignature.selector);
        reg.sign(ROOT, keccak256(other), pk, sig);
    }
    function test_thiefCannotReplaceTheBackup() public {
        _signed();
        bytes32 r2 = keccak256("two");
        _allow(pk, reg.message(reg.SIGN(), r2, keccak256(other)));
        vm.expectRevert(ProofRegistry.WrongBackup.selector);
        reg.sign(r2, keccak256(other), pk, sig);
        vm.expectRevert(ProofRegistry.WrongBackup.selector);
        reg.sign(r2, 0, pk, sig);
    }
    function test_backupCannotBeTheSameKey() public {
        vm.expectRevert(ProofRegistry.WrongBackup.selector);
        reg.sign(ROOT, K, pk, sig);
    }
    function test_cannotSignTwice() public {
        _signed();
        vm.expectRevert(ProofRegistry.AlreadySigned.selector);
        reg.sign(ROOT, B, pk, sig);
    }
    function test_strangerCannotBlockTheRealCompany() public {
        _allow(other, reg.message(reg.SIGN(), ROOT, 0));
        reg.sign(ROOT, 0, other, sig);
        _signed(); _check();
        require(_company() == K, "company blocked");
    }
    function test_signatureDoesNotWorkOnAnotherChainOrContract() public {
        ProofRegistry second = new ProofRegistry(0);
        vm.expectRevert(PostQuantum.InvalidSignature.selector);
        second.sign(ROOT, B, pk, sig);
        vm.chainId(1);
        vm.expectRevert(PostQuantum.InvalidSignature.selector);
        reg.sign(ROOT, B, pk, sig);
    }
    function test_signSignatureCannotRevoke() public {
        _signed();
        vm.expectRevert(PostQuantum.InvalidSignature.selector);
        reg.revoke(ROOT, K, pk, sig);
    }
    function test_companyRevokes() public {
        _signed(); _check(); _revoke(pk);
        require(_company() == 0, "still valid");
        vm.expectRevert(ProofRegistry.AlreadyRevoked.selector);
        reg.revoke(ROOT, K, pk, sig);
        vm.expectRevert(ProofRegistry.AlreadySigned.selector);
        reg.sign(ROOT, B, pk, sig);
    }
    function test_backupRevokes() public {
        _signed(); _check(); _revoke(backup);
        require(_company() == 0, "still valid");
    }
    function test_strangerCannotRevokeOrRetire() public {
        _signed();
        vm.expectRevert(ProofRegistry.NotAllowed.selector);
        reg.revoke(ROOT, K, other, sig);
        vm.expectRevert(ProofRegistry.NotAllowed.selector);
        reg.retire(K, other, sig);
    }
    function test_cannotRevokeUnsigned() public {
        vm.expectRevert(ProofRegistry.NotSigned.selector);
        reg.revoke(ROOT, K, pk, sig);
    }
    function test_backupRetiresAStolenKeyAndOldRecordsStay() public {
        _signed(); _check(); _retire(backup);
        require(_company() == K, "old record lost");
        vm.expectRevert(ProofRegistry.KeyRetired.selector);
        reg.sign(keccak256("fake"), B, pk, sig);
        vm.expectRevert(ProofRegistry.KeyRetired.selector);
        reg.retire(K, backup, sig);
    }
    function test_backupCannotSignRecordsForTheCompany() public {
        _signed();
        bytes32 r2 = keccak256("two");
        _allow(backup, reg.message(reg.SIGN(), r2, 0));
        reg.sign(r2, 0, backup, sig);
        (uint64 at,) = reg.records(r2, K);
        require(at == 0, "backup signed as company");
    }
    function test_wrongLengthsFail() public {
        vm.expectRevert(PostQuantum.WrongLength.selector);
        reg.sign(ROOT, B, new bytes(1951), sig);
        vm.expectRevert(PostQuantum.WrongLength.selector);
        reg.sign(ROOT, B, pk, new bytes(3310));
    }
    function test_noPrecompileMeansNotValid() public {
        vm.etch(pre, "");
        vm.expectRevert(PostQuantum.InvalidSignature.selector);
        reg.sign(keccak256("x"), B, pk, sig);
    }
}

contract PaydayTest is Base {
    Payday pd;
    Token tok;
    address[] workers;
    uint256[] amounts;
    uint256 constant END = T0 + 30 days;

    function setUp() public override {
        super.setUp();
        pd = new Payday(reg);
        tok = new Token();
        tok.mint(address(this), 1000);
        pd.deposit(K, address(tok), 1000);
        workers = [address(0xA1), address(0xB2)];
        amounts = [uint256(300), 200];
    }
    function _ok(bytes memory by, uint256 n) internal {
        _allow(by, pd.message(pd.PAY(), K, pd.listHash(address(tok), workers, amounts, END, n)));
    }
    function _pay(bytes memory by) internal { pd.pay(K, address(tok), workers, amounts, END, by, sig); }

    function test_paysTheSignedList() public {
        _ok(pk, 0); _pay(pk);
        require(tok.balanceOf(address(0xA1)) == 300 && tok.balanceOf(address(0xB2)) == 200, "paid");
        require(pd.balanceOf(K, address(tok)) == 500, "left");
    }
    function test_changedAmountOrWorkerFails() public {
        _ok(pk, 0);
        amounts[0] = 301;
        vm.expectRevert(PostQuantum.InvalidSignature.selector); _pay(pk);
        amounts[0] = 300; workers[0] = address(0xE1);
        vm.expectRevert(PostQuantum.InvalidSignature.selector); _pay(pk);
    }
    function test_sameSignatureCannotPayTwice() public {
        _ok(pk, 0); _pay(pk);
        vm.expectRevert(PostQuantum.InvalidSignature.selector); _pay(pk);
    }
    function test_strangerCannotPay() public {
        _ok(other, 0);
        vm.expectRevert(Payday.NotAllowed.selector); _pay(other);
    }
    function test_cannotSpendAnotherCompanysMoney() public {
        tok.mint(address(this), 5000);
        pd.deposit(keccak256(other), address(tok), 5000);
        amounts[0] = 801;
        _ok(pk, 0);
        vm.expectRevert(Payday.NotEnough.selector); _pay(pk);
    }
    function test_expires() public {
        _ok(pk, 0); vm.warp(END + 1);
        vm.expectRevert(Payday.Expired.selector); _pay(pk);
    }
    function test_badLists() public {
        amounts.pop();
        vm.expectRevert(Payday.BadList.selector); _pay(pk);
        delete workers; delete amounts;
        vm.expectRevert(Payday.BadList.selector); _pay(pk);
        workers = [address(0)]; amounts = [uint256(1)];
        _ok(pk, 0);
        vm.expectRevert(Payday.BadList.selector); _pay(pk);
    }
    function test_backupWaitsSevenDaysAfterRetire() public {
        _signed(); _ok(pk, 0); _ok(backup, 0);
        vm.expectRevert(Payday.NotAllowed.selector); _pay(backup);
        _retire(backup);
        vm.expectRevert(Payday.NotAllowed.selector); _pay(pk);
        vm.warp(T0 + 7 days - 1);
        vm.expectRevert(Payday.NotAllowed.selector); _pay(backup);
        vm.warp(T0 + 7 days);
        _pay(backup);
        require(tok.balanceOf(address(0xA1)) == 300, "rescue");
    }
    function test_countsOnlyWhatArrived() public {
        tok.setFee(10); tok.mint(address(this), 100);
        pd.deposit(K, address(tok), 100);
        require(pd.balanceOf(K, address(tok)) == 1090, "fee");
    }
    function test_tokenCannotCallBackIn() public {
        _ok(pk, 0); tok.setPoke(address(pd));
        vm.expectRevert(Payday.TransferFailed.selector); _pay(pk);
    }
    function test_notATokenFails() public {
        vm.expectRevert(Payday.TransferFailed.selector);
        pd.deposit(K, address(0x1234), 1);
    }
}
