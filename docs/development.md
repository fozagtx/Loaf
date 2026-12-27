# Development

Requirements: [Node.js](https://nodejs.org) 22.12 or newer and a Postgres database. To change the contracts you also need [Rust](https://rustup.rs) with the `wasm32v1-none` target, and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```bash
git clone https://github.com/fozagtx/Loaf.git
cd Loaf
npm install
npm run contracts:build
npm run deploy:testnet        # puts your own contracts on the test network
# add DATABASE_URL to .env.local
npm run dev                   # http://localhost:3000
```

The app makes its own tables the first time it needs them.

`deploy:testnet` is free. It writes the settings to `.env.local`, and makes test wallets for the admin, the trustee and the payment company in `.env.wallets`. Import those into a wallet app to use the desks. Git ignores both files, so keep a copy.

## Settings

| Setting | What it does |
| --- | --- |
| `DATABASE_URL` | Any Postgres, such as [Neon](https://neon.tech) |
| `SESSION_SECRET` | Keeps people logged in |
| `LOAN_ID_SECRET` | Mixed into every loan's ID. Never change it once loans exist |
| `NEXT_PUBLIC_…` | The network and the contract addresses |
| `TEST_USDC_ISSUER_SECRET` | Optional, for the test network. Lets people get practice USDC in the app |

`deploy:testnet` fills in all of them except `DATABASE_URL`.

## Pages

| Page | Who |
| --- | --- |
| `/market`, `/loans/…` | Everyone |
| `/join` | New lenders and buyers |
| `/sell`, `/offers`, `/mine` | Approved members |
| `/trustee`, `/payments`, `/admin` | The one wallet that runs each desk |

## Tests

```bash
npm test                 # money, dates, login and the marketplace rules
npm run contracts:test   # the contracts
npm run typecheck        # types
npm run check:testnet    # the example and the rules on the test network, about 7 minutes
```

`npm run check:testnet -- --quick` skips the slowest part, filling a loan with 20 owners.

## Repository

```
contracts/          The four contracts and their tests
app/                The home page, the app, its server actions and PDF routes
components/app/     The screens
components/landing/ The home page
components/ui/      Buttons, fields, sheets and cards
components/crumb.tsx  Crumb, the slice of toast
lib/market/         The rules: who can do what, and what is saved
lib/stellar/        Talks to the contracts
lib/wallet.ts       The wallet pop-up and signing
lib/loan.ts         Due dates, late loans and shares
lib/schema.ts       The database tables
scripts/            Puts the contracts on the test network and checks them there
tests/              The app's tests
docs/               How it works, and this guide
```

The server prepares each transaction, the wallet signs it, and the server checks it again before sending it to Stellar.

## What we reused

The interface builds on the author's own [Pawlearn](https://github.com/fozagtx/Pawlearn) and [Punnet](https://github.com/fozagtx/punnet). Its cards are adapted from [VengeanceUI](https://github.com/Ashutoshx7/VengeanceUI) (MIT).
