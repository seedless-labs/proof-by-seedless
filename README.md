# proof by seedless

get paid in crypto, prove it anywhere.

People paid in crypto have no payslip. A company signs their pay record, X Layer checks the signature with its post-quantum precompile, and the worker shares only the payments they choose.

Built by seedless labs from 30 December 2026. Seedless, our payout app, existed before that date. Everything in this repo is new.

## what is live

The registry contract, the pay record format, and the sign and verify scripts. The web app is next.

## check it yourself

No account, key or money needed.

    npm install
    npm run verify

This reads our transaction from X Layer, rebuilds the record from the shared payments, asks the ML-DSA-65 precompile again, then edits one amount and shows it is refused.

## how it works

1. A pay record is a list of payments. Each gets a random salt and becomes a leaf in a hash tree.
2. The company signs the root with an ML-DSA-65 key (FIPS 204). The signature is tied to this action, chain and contract.
3. `ProofRegistry.sign` sends key, signature and message to the precompile at `0x786c617965720000000000000000000000000100` and stores the result.
4. The worker shares chosen payments. The rest stay as hashes, so the reader sees "2 of 4" and nothing about the other two.

Only hashes, the company's public key and the signature go on chain. A company can take back a record.

## limits

- Shared files hide wallet addresses and transactions, because an address would reveal the hidden months. So the reader relies on the company's signature for where the money came from.
- A valid signature proves a key signed the record. Tying that key to a real company is the web app's job.
- The precompile exists only on X Layer, so the Solidity tests use a stand-in. `node scripts/dry-run.mjs` runs the compiled contract against the real one for free.
- The contract has not had an outside audit.

## tests

    FORGE=~/.foundry/bin/forge npm test
