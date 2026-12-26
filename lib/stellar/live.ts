import { randomBytes } from "node:crypto";

import { Account, Address, Asset, authorizeEntry, buildAuthorizationEntryPreimage, nativeToScVal, Operation, rpc, scValToNative, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk";

import { STATUSES } from "@/lib/loan";

import { agreedTo, invocation, type Contracts, type Invocation } from "./calls";
import { chainError, ChainError } from "./errors";
import type { Call, Chain, ChainConfig, ChainLoan, Sale, SharedCall } from "./types";

type Settings = Contracts & { rpcUrl: string; passphrase: string; usdc: string };

/** Any account can be named when only reading. */
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
/** Enough to get in when the network is busy: 0.01 XLM. */
const FEE = "100000";
/** A ledger closes about every five seconds. This is a little under 24 hours. */
const A_DAY_OF_LEDGERS = 17_000;
const TIME_TO_SIGN = 10 * 60;

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const address = (wallet: string) => Address.fromString(wallet).toScVal();
const bytes = (id: string) => nativeToScVal(Uint8Array.from(Buffer.from(id, "hex")));

export function liveChain({ rpcUrl, passphrase, usdc, ...contracts }: Settings): Chain {
  const server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http://localhost") });

  const build = (source: Account, { contract, fn, args }: Invocation, auth?: xdr.SorobanAuthorizationEntry[]) =>
    new TransactionBuilder(source, { fee: FEE, networkPassphrase: passphrase })
      .addOperation(Operation.invokeContractFunction({ contract, function: fn, args, auth }))
      .setTimeout(TIME_TO_SIGN)
      .build();

  async function read<T>(contract: string, fn: string, ...args: xdr.ScVal[]): Promise<T> {
    const result = await server.simulateTransaction(build(new Account(NOBODY, "0"), { contract, fn, args }));
    if (rpc.Api.isSimulationError(result)) throw chainError(result.error);
    return scValToNative(result.result!.retval) as T;
  }

  /** The same, but null for the errors that only mean "there isn't one". */
  async function find<T>(codes: number[], ...ask: Parameters<typeof read>): Promise<T | null> {
    try {
      return await read<T>(...ask);
    } catch (error) {
      if (error instanceof ChainError && codes.includes(error.code ?? 0)) return null;
      throw error;
    }
  }

  async function account(wallet: string) {
    try {
      return await server.getAccount(wallet);
    } catch (error) {
      if (/not found/i.test(String((error as Error).message))) throw new ChainError("This wallet is new to Stellar’s test network. Open your account and press “Set up my wallet”.");
      throw error;
    }
  }

  async function loan(loanId: string): Promise<ChainLoan | null> {
    type Raw = { lender: string; file: Uint8Array; token?: string | null; received: bigint; terms: { units: bigint; repayment: bigint; due_dates: bigint[]; rate: number; already_repaid: number } };
    const raw = await find<Raw>([3], contracts.registry, "loan", bytes(loanId));
    if (!raw) return null;
    const status = await read<number>(contracts.registry, "status", bytes(loanId));
    return {
      lender: raw.lender,
      file: hex(raw.file),
      token: raw.token ?? null,
      received: raw.received,
      status: STATUSES[status],
      terms: {
        units: Number(raw.terms.units),
        repayment: raw.terms.repayment,
        dueDates: raw.terms.due_dates.map((at) => new Date(Number(at) * 1000)),
        rate: raw.terms.rate,
        alreadyRepaid: raw.terms.already_repaid,
      },
    };
  }

  /** True when a signed transaction does what the app asked for and nothing more. */
  function isCall(operations: Transaction["operations"], call: Call | "setUp") {
    const [operation, ...more] = operations;
    if (more.length || !operation) return false;
    if (call === "setUp") return operation.type === "changeTrust";
    if (operation.type !== "invokeHostFunction" || operation.func.type !== "hostFunctionTypeInvokeContract") return false;
    const { contract, fn, args } = invocation(call, contracts);
    const asked = new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contract).toScAddress(), functionName: fn, args });
    return operation.func.invokeContract.toXdr("base64") === asked.toXdr("base64");
  }

  const tokenOf = async (call: SharedCall) => (call.fn === "settle" ? ((await loan(call.sale.loanId))?.token ?? null) : null);

  return {
    loan,

    async config() {
      const raw = await read<{ admin: string; trustee: string; payment_company: string; treasury: string; usdc: string }>(contracts.registry, "config");
      return { admin: raw.admin, trustee: raw.trustee, paymentCompany: raw.payment_company, treasury: raw.treasury, usdc: raw.usdc } satisfies ChainConfig;
    },

    isApproved: (wallet) => read(contracts.registry, "is_approved", address(wallet)),

    async owners(token) {
      const list = await read<{ wallet: string; units: bigint }[]>(token, "owners");
      return list.map((owner) => ({ wallet: owner.wallet, units: Number(owner.units) }));
    },

    isFrozen: (token, wallet) => read(token, "is_frozen", address(wallet)),
    isPaused: (token) => read(token, "paused"),
    toCollect: (loanId, wallet) => read(contracts.splitter, "balance", bytes(loanId), address(wallet)),

    async sale(agreement) {
      type Raw = { loan_id: Uint8Array; seller: string; buyer: string; units: bigint; price: bigint; agreement: Uint8Array; sign_by: bigint };
      const raw = await read<Raw | null | undefined>(contracts.swap, "sale", bytes(agreement));
      if (!raw) return null;
      return { loanId: hex(raw.loan_id), seller: raw.seller, buyer: raw.buyer, units: Number(raw.units), price: raw.price, agreement: hex(raw.agreement), signBy: new Date(Number(raw.sign_by) * 1000) } satisfies Sale;
    },

    // 6: no account, 13: an account that can't hold USDC yet.
    usdc: (wallet) => find<bigint>([6, 13], usdc, "balance", address(wallet)),

    async prepare(call: Call, signer, firstSignature) {
      const ask = invocation(call, contracts);
      const source = await account(signer);
      const sequence = source.sequenceNumber();
      const fresh = () => new Account(signer, sequence);

      // Stellar works out what each side has to agree to.
      let tx = build(fresh(), ask);
      let result = await server.simulateTransaction(tx);
      if (rpc.Api.isSimulationError(result)) throw chainError(result.error);

      const auth = result.result?.auth ?? [];
      const others = auth.filter((entry) => entry.credentials.type !== "sorobanCredentialsSourceAccount");
      if (others.length !== (firstSignature ? 1 : 0)) throw new ChainError("Your wallet can’t sign this on its own.");
      if (firstSignature) {
        // Put the first person's signature in, then check the whole thing as Stellar will.
        const signed = xdr.SorobanAuthorizationEntry.fromXdr(firstSignature, "base64");
        tx = build(fresh(), ask, [...auth.filter((entry) => !others.includes(entry)), signed]);
        result = await server.simulateTransaction(tx);
        if (rpc.Api.isSimulationError(result)) throw chainError(result.error);
      }
      if (rpc.Api.isSimulationRestore(result)) throw new ChainError("This loan hasn’t been used for months, so Stellar put it in storage. Ask the admin to bring it back.");
      return rpc.assembleTransaction(tx, result).build().toXdr();
    },

    async ask(call, signer) {
      const until = (await server.getLatestLedger()).sequence + A_DAY_OF_LEDGERS;
      const entry = new xdr.SorobanAuthorizationEntry({
        credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
          new xdr.SorobanAddressCredentials({
            address: Address.fromString(signer).toScAddress(),
            nonce: randomBytes(8).readBigInt64BE(),
            signatureExpirationLedger: until,
            signature: xdr.ScVal.scvVoid(),
          }),
        ),
        rootInvocation: agreedTo(call, contracts, await tokenOf(call)),
      });
      return { entry: entry.toXdr("base64"), toSign: buildAuthorizationEntryPreimage(entry, until, passphrase).toXdr("base64") };
    },

    async answer(entry, signature, signer) {
      const asked = xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64");
      if (asked.credentials.type !== "sorobanCredentialsAddress") throw new Error("Only wallet signatures can be added.");
      const until = asked.credentials.address.signatureExpirationLedger;
      try {
        const signed = await authorizeEntry(asked, async () => ({ signature: Uint8Array.from(Buffer.from(signature, "base64")), publicKey: signer }), until, passphrase);
        return signed.toXdr("base64");
      } catch {
        throw new ChainError("That signature doesn’t match. Check that your wallet is on the right account and try again.");
      }
    },

    async setUp(wallet) {
      let source;
      try {
        source = await server.getAccount(wallet);
      } catch {
        await server.fundAddress(wallet);
        source = await server.getAccount(wallet);
      }
      if ((await find<bigint>([6, 13], usdc, "balance", address(wallet))) !== null) return null;
      const [code, issuer] = (await read<string>(usdc, "name")).split(":");
      return new TransactionBuilder(source, { fee: FEE, networkPassphrase: passphrase })
        .addOperation(Operation.changeTrust({ asset: new Asset(code, issuer) }))
        .setTimeout(TIME_TO_SIGN)
        .build()
        .toXdr();
    },

    async send(signed, signer, call) {
      const tx = TransactionBuilder.fromXdr(signed, passphrase);
      if (!("source" in tx) || tx.source !== signer) throw new ChainError("Your wallet signed with a different account. Switch back and try again.");
      if (!isCall(tx.operations, call)) throw new ChainError("Your wallet sent back something else. Nothing moved. Try again.");
      const sent = await server.sendTransaction(tx);
      if (sent.status === "ERROR") throw new ChainError("Stellar didn’t accept this. Nothing moved. Try again.");
      // It is already on its way, so a dropped connection from here on doesn't mean that nothing moved.
      const result = await server.pollTransaction(sent.hash, { attempts: 30 }).catch(() => ({ status: rpc.Api.GetTransactionStatus.NOT_FOUND }) as const);
      if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return { hash: sent.hash, value: result.returnValue ? scValToNative(result.returnValue) : null };
      }
      if (result.status === rpc.Api.GetTransactionStatus.NOT_FOUND) throw new ChainError("Stellar is taking longer than usual. Wait a minute, then open this page again to see if it went through.");
      throw new ChainError("Something changed while you were signing, so nothing moved. Try again.");
    },
  };
}
