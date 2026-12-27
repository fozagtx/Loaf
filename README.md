<div align="center">

<img src="app/icon.svg" alt="" width="72" />

# Loaf

**Sell a slice of a loan. Get cash today.**

A marketplace where small lenders sell part of a loan, and buyers get paid as it's repaid. A slice of toast explains every number.

[Open the app](https://useloaf.vercel.app) · [How it works](docs/how-it-works.md) · [Test results](docs/how-it-works.md#what-we-tested) · [Development](docs/development.md)

</div>

![The Loaf home page](docs/images/home.png)

## The problem

A small lender's money is stuck until the borrower pays it back.

**Wait it out**, and there is nothing left to lend to the next business.

**Sell the loan on paper**, and someone has to go first: pay before getting the loan, or hand over the loan before getting paid. The buyer also has to trust that it wasn't already sold to someone else.

## The solution

Loaf cuts a loan into units of $1. The lender picks how many to sell and keeps the rest.

A lender has a $50,000 loan that pays back $4,500 a month for a year. They sell 40% of it for $19,600. They get cash today, and the buyer collects $1,800 of every repayment.

```text
  THE LENDER            THE SWAP              EVERY REPAYMENT

  adds a loan,   -->    20,000 units   -->    $4,500 comes in
  a trustee             and $19,600                 |
  checks it,            change hands          +-----+-----+
  40% goes on sale      in one step           |           |
                                           $2,700      $1,800
                                          to lender   to buyer
```

If either half of the swap fails, nothing moves.

| | Wait it out | Sell on paper | Loaf |
| --- | :---: | :---: | :---: |
| Cash before the loan is repaid | No | Yes | **Yes** |
| Sell only a slice of the loan | - | Depends | **Yes** |
| Units and money move at the same moment | - | No | **Yes** |
| The same loan can't be added twice | - | Depends | **Yes** |
| Each repayment is split by code | - | Depends | **Yes** |

## The product

### Pick how much to sell

Tap the loaf to choose how big a slice of the loan to sell. Crumb, the slice of toast, says what you'd get after the 1% fee. A lender always keeps at least 10%, so they still care if the loan is repaid.

<img src="docs/images/sell.png" alt="A lender sells 40% of a $24,000 delivery van loan for $9,400 and would get $9,306" width="760" />

### See what you'd collect before you buy

Every loan shows its interest, its repayments and the months left. Take all of a listing or part of it, at the asking price or your own.

<img src="docs/images/buy.png" alt="A $50,000 shop stock loan with 40% for sale. Crumb says the buyer would collect up to $1,800 a month" width="760" />

### Swap in one step

Both sides sign the same agreement with their wallets. Then the units and the money change hands together.

<img src="docs/images/sign.png" alt="The buyer signs to pay $19,600 for 40% of a loan" width="760" />

### Collect as it's repaid

When a repayment arrives, everyone's share is ready to collect. Need cash sooner? Sell your units on.

<img src="docs/images/collect.png" alt="A repayment came in and the buyer can collect $1,800" width="760" />

### Every loan is checked first

A trustee opens the papers, calls the borrower and compares the numbers. No loan goes on sale before that.

<img src="docs/images/trustee.png" alt="The trustee desk with one loan to check" width="760" />

## Who it is for

- **Small lenders** who want to lend again without waiting a year.
- **Buyers** who want a share of real repayments, from $100 worth of units.
- **Trustees and payment companies** who check the loans and pass the repayments on. Each has their own desk in the app.

## Safety and privacy

- **Your wallet is your login.** There is no password. Loaf never holds your units, and nothing leaves your wallet without your signature.
- **Papers stay private.** Only the lender, the trustee and the admin can open them. Stellar gets a fingerprint, not the file.
- **Only approved businesses can own units.** The contract refuses any other wallet.
- **A lost wallet isn't the end.** Its units can move to a new one, but only when the admin and the trustee both sign.
- **Buyers can lose money.** If the borrower stops paying, every owner shares the loss. Loaf says so before you sign.

## Status

Loaf is live at [useloaf.vercel.app](https://useloaf.vercel.app), on Stellar's **test network**. No real money moves.

| Contract | On Stellar |
| --- | --- |
| Registry: members, loans and their status | [`CC5V6RG7…EWYOE5`](https://stellar.expert/explorer/testnet/contract/CC5V6RG7UVJGRW5TT2LR6AGRPNBHCV2GYJXQWSCDJ2AB2R63V7EWYOE5) |
| Swap: units for USDC, in one step | [`CCOZVN75…FASAFT`](https://stellar.expert/explorer/testnet/contract/CCOZVN75JMP6IETMTP3MN7AKY23QVZP6RL6BRRMXUHHBZRUBMQFASAFT) |
| Splitter: shares out each repayment | [`CB6V2DNM…T2A6NC`](https://stellar.expert/explorer/testnet/contract/CB6V2DNMQYJDM4OHH3VNP6T3XASVBZGTSRRRFDHYYUBRKKD5VFT2A6NC) |
| Loan token: the units of one loan | A new one for every loan |

| Test in December 2026 | Result |
| --- | --- |
| The $50,000 example, for all 12 repayments, on the test network | Every amount correct |
| Rules that must refuse something, on the test network | All refused |
| Contract tests | 25 of 25 |
| App tests | 35 of 35 |

No security expert has checked the contracts yet, and no real lender has tried Loaf. The tests signed with a stand-in for a wallet, so expect surprises with real ones.

**Next:** a security check, and a first sale between two real people.

## Built with

- **[Stellar](https://stellar.org)** for the four contracts, written in Rust with Soroban. They:
  - keep the list of approved wallets and checked loans
  - swap units for USDC in one step
  - split each repayment between the owners
- **[Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit)** for the wallet pop-up.
- **Next.js** for the app.
- **[Neon](https://neon.tech) Postgres** for listings, offers and private papers.

We combined coders in the building process: a person for the ideas and decisions, and Claude Code, an AI coding agent, for writing the code.

```bash
npm install
npm run dev     # the app, at http://localhost:3000
npm test        # the test suite
```

The app needs a database and contracts to run. The [development guide](docs/development.md) sets up both.

## License

[MIT](LICENSE)
