# proof by seedless

get paid in crypto, prove it anywhere.

People paid in crypto have no payslip. A company signs their pay record, X Layer checks the signature with its post-quantum precompile, and the worker shares only the payments they choose.

Built by seedless labs from 30 December 2026. Seedless, our payout app, existed before that date. Everything in this repo is new.

## where it stands

Built: the contracts, the payment reader, the server checks and the web app.

Live on X Layer mainnet (chain 196) since 31 December 2026:

- `ProofRegistry`: [0xa9ecce8d1fa6276fbe4fcce5de33f240ae537894](https://web3.okx.com/explorer/x-layer/evm/address/0xa9ecce8d1fa6276fbe4fcce5de33f240ae537894)
- `Payday`: [0x5999193efa7bab77d411b29dc563a729c7c54e31](https://web3.okx.com/explorer/x-layer/evm/address/0x5999193efa7bab77d411b29dc563a729c7c54e31)

Both addresses and their transactions are in `deployment.json`.

First real record, signed 31 December 2026: [0x54f68310…1a5c](https://web3.okx.com/explorer/x-layer/evm/tx/0x54f68310b568225f991fd5a4f69ca6ca2433c6a5609fe6c352f8f803a79b1a5c). It covers one payment Seedless Labs made for design work, approved by the wallet that sent it. The chain holds no name and no amount.

## try it

    npm install
    ~/.foundry/bin/forge build
    npm run build
    npm run dev

Open http://127.0.0.1:8792 and press "try it with a sample". You go through as the worker, the company and the landlord. The sample signs with a real ML-DSA-65 key and asks X Layer mainnet to check it, with no wallet and no money. Reading real payments needs a free Alchemy key in `ALCHEMY_KEY`.

    npm run rehearse

runs the compiled contracts against X Layer's real precompile through eth_call: sign, check, payday, and what must be refused.

## how it works

1. The worker pastes a payment link. We read USDC and USDT payments from Solana, Ethereum, Base, Polygon, Arbitrum, BNB Chain and X Layer. Nobody types an amount.
2. Payments become salted leaves in a hash tree with one root.
3. The company opens the link and approves with the wallet that paid. That approval names its ML-DSA-65 (FIPS 204) key.
4. The company key signs the root. Our server checks each payment again on its own chain, checks the wallet approval, and pays the X Layer fee.
5. `ProofRegistry` asks the precompile at `0x786c617965720000000000000000000000000100` to check the signature, then stores the time. A second quantum-safe signature records that the payments and paying wallet were checked.
6. The worker chooses payments to share. The reader's browser rebuilds the root, asks X Layer, and looks for the company's key in the company's own website settings (a DNS TXT record at `_proof`).

A company also saves a backup key. It can take back a record or stop a lost key, and it can never sign.

`Payday` holds a company's pay on X Layer and releases it only when the company's quantum-safe key signs the exact list. It has no owner and no admin.

There is no database. Shared data sits after the # in a link, which browsers do not send to servers.

## for companies: the 1099 check

`/year` adds up what one wallet paid each person in 2026 and shows who got $2,000 or more. The company marks who is a US contractor and saves the list. If a network could not be read to the end, the page says so. X Layer is not counted yet.

## on paper

A worker can print the proof as a one-page document. Its code opens the live check, because paper can be edited.

## limits

- A worker could pay themselves from a second wallet. So until the company's website confirms the key, the reader is told that we could not confirm who the payer is.
- Shared files hide wallet addresses and transactions, because an address would reveal the hidden months. So the reader relies on our check, made when the company signed, that the payments exist.
- Payments and the paying wallet's approval use the chains' normal signatures. The company signature and our check are the quantum-safe parts.
- The company key lives in the company's browser.
- `Payday` is a contract only. It has no screen yet.
- The precompile exists only on X Layer, so the Solidity tests use a stand-in. The rehearsal uses the real one.
- The contracts have not had an outside audit.

## tests

    FORGE=~/.foundry/bin/forge npm test
