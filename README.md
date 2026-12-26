# Loaf

Small lenders sell part of a loan. Buyers get paid as it's repaid.

Loaf runs on Stellar's test network. No real money moves.

## Run it

You need Node 22.12 or newer, a Postgres database, Rust with the `wasm32v1-none` target, and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```bash
npm install
npm run contracts:build
npm run deploy:testnet   # puts the contracts on the test network and writes .env.local
# add DATABASE_URL to .env.local
npm run dev
```

The tables are made the first time the app needs them. [`.env.example`](.env.example) lists every setting.

`deploy:testnet` also makes test wallets for the admin, the trustee and the payment company, and keeps them in `.env.wallets`. Import them into a wallet app to use the desks. Git ignores both files.

## How it fits together

| Folder | What it holds |
| --- | --- |
| `contracts/` | Four Soroban contracts: the loan registry, the loan token, the swap and the splitter |
| `lib/market/` | The rules: who can do what, and what is saved |
| `lib/stellar/` | Talks to the contracts. The server prepares each transaction, the wallet signs it, and the server checks it before sending |
| `app/` | Pages, server actions and the PDF routes |
| `components/` | The design system's parts and the screens |
| `scripts/` | Puts the contracts on the test network and checks them there |

Stellar decides who owns what. The database keeps a copy so lists load fast, plus everything that must stay private: business papers, loan papers and bank references. Stellar only gets fingerprints of those.

## Who does what

| Page | Who |
| --- | --- |
| `/market`, `/loans/…` | Everyone |
| `/join` | New lenders and buyers |
| `/sell`, `/offers`, `/mine` | Approved members |
| `/trustee`, `/payments`, `/admin` | The one wallet each desk belongs to |

## Check it

```bash
npm test                 # money, dates, login and marketplace rules
npm run contracts:test   # the contracts
npm run typecheck
npm run check:testnet    # the worked example, on the real test network
```

## Wallets

People log in by signing a short message. Buying works with every wallet in the list. Selling needs a wallet that can sign ahead of time: Varial, Hana, Klever, OneKey or Ghostsig.
