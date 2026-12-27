# How it works

## From loan to cash

1. **Join.** A business connects its Stellar wallet and adds its registration document. The admin reads it and approves the wallet.
2. **Add a loan.** The lender types in the terms and adds the loan agreement.
3. **Check it.** The trustee confirms that the original papers are there, the borrower agrees, and the numbers match. Approving the loan creates its units, one for each $1.
4. **List it.** The lender picks how many units to sell, and the price.
5. **Agree.** A buyer offers a price. The seller accepts, refuses or names another. An offer ends after 72 hours without an answer.
6. **Sign.** Both sides sign one agreement with their wallets. Changing a single letter cancels both signatures.
7. **Swap.** One transaction moves the units to the buyer, the money to the seller and 1% to Loaf. If any part fails, nothing moves.
8. **Collect.** The payment company sends in each repayment. The splitter shares it out, and each owner collects when they like.

## The example

A $50,000 loan at 14.5% a year pays back $4,500 a month for 12 months. The lender sells 20,000 units, or 40%, for $19,600.

| Who | What | Amount |
| --- | --- | --- |
| Buyer | Pays | $19,600 |
| Loaf | Keeps its 1% fee | $196 |
| Seller | Gets today | $19,404 |
| Buyer | Collects from each repayment | $1,800 |
| Lender | Collects from each repayment | $2,700 |
| Buyer | Collects in all, if every repayment arrives | $21,600 |

## The contracts

| Contract | What it does |
| --- | --- |
| Registry | Approves wallets, stores loans, and works out if a loan is late |
| Loan token | Holds the units of one loan, freezes wallets and moves the units of a lost one |
| Swap | Checks both signatures, then moves units and money together |
| Splitter | Takes in repayments and holds each owner's share until they collect |

These rules are in the contracts, so the app can't skip them:

| Rule | Limit |
| --- | --- |
| Smallest sale | 100 units |
| Owners of one loan | 20 |
| The lender keeps | At least 10% |
| A loan is late | More than 5 days after a repayment was due |
| A loan is in default, and can't be sold | More than 90 days after |
| A bank reference | Works once |
| Moving a lost wallet's units | The admin and the trustee both sign |

## What is saved and where it goes

| What | Where it goes |
| --- | --- |
| Who owns which units, prices and repayments | To Stellar, where anyone can see them |
| Loan amount, interest and schedule | To Stellar |
| Loan papers and business documents | To the database. The lender, trustee and admin can open a loan's papers |
| Bank references and agreements | To the database. Stellar gets a fingerprint |
| Names, listings, offers and requests | To the database |

## Wallets

People pick a wallet in a pop-up and sign a short message to log in.

| Wallet | Buy | Sell |
| --- | :---: | :---: |
| Varial, Hana, Klever, OneKey, Ghostsig | Yes | Yes |
| xBull, LOBSTR, Bitget | Yes | Not yet |

A seller signs before the buyer does, so their wallet has to be able to sign ahead of time. The second row can't do that yet. This table comes from what each wallet says it supports, not from trying each one.

## What we tested

`npm run check:testnet` runs the example and the rules on Stellar's test network, with real signatures. All of it passed in December 2026.

| Test | Result |
| --- | --- |
| The buyer pays $19,600, the seller gets $19,404 and the fee is $196 | Passed |
| $4,500 splits into $2,700 and $1,800 | Passed |
| After 12 repayments the buyer has $21,600 and the loan is repaid | Passed |
| A buyer with too little USDC | Refused |
| A wallet that isn't approved | Refused |
| The same loan, added twice | Refused |
| The same bank reference, used twice | Refused |
| A lender selling down to less than 10% | Refused |
| A 21st owner | Refused |
| Selling a loan in default | Refused |
| A frozen wallet selling or collecting | Refused |
| Moving a lost wallet's units with only the admin's signature | Refused |

The whole journey, from joining to collecting, also passed in a browser with the buyer on a phone-sized screen. That test used a stand-in for the Varial wallet.
