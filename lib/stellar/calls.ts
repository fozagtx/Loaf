import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";

import type { Call, Sale, SharedCall } from "./types";

export type Contracts = { registry: string; swap: string; splitter: string };

export type Invocation = { contract: string; fn: string; args: xdr.ScVal[] };

const address = (wallet: string) => Address.fromString(wallet).toScVal();
const bytes = (hex: string) => nativeToScVal(Uint8Array.from(Buffer.from(hex, "hex")));
const i128 = (n: bigint | number) => nativeToScVal(BigInt(n), { type: "i128" });
const u64 = (date: Date) => nativeToScVal(BigInt(Math.floor(date.getTime() / 1000)), { type: "u64" });
const u32 = (n: number) => nativeToScVal(n, { type: "u32" });

/** A Rust struct is a map whose keys are in alphabetical order. */
function struct(fields: Record<string, xdr.ScVal>) {
  const entries = Object.keys(fields)
    .sort()
    .map((key) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: fields[key] }));
  return xdr.ScVal.scvMap(entries);
}

const saleValue = (sale: Sale) =>
  struct({
    loan_id: bytes(sale.loanId),
    seller: address(sale.seller),
    buyer: address(sale.buyer),
    units: i128(sale.units),
    price: i128(sale.price),
    agreement: bytes(sale.agreement),
    sign_by: u64(sale.signBy),
  });

export function invocation(call: Call, at: Contracts): Invocation {
  switch (call.fn) {
    case "approve_member":
    case "remove_member":
      return { contract: at.registry, fn: call.fn, args: [address(call.wallet)] };
    case "register_loan": {
      const { terms } = call;
      const values = struct({
        units: i128(terms.units),
        repayment: i128(terms.repayment),
        due_dates: xdr.ScVal.scvVec(terms.dueDates.map(u64)),
        rate: u32(terms.rate),
        already_repaid: u32(terms.alreadyRepaid),
      });
      return { contract: at.registry, fn: call.fn, args: [address(call.lender), bytes(call.loanId), values, bytes(call.file)] };
    }
    case "approve_loan":
    case "refuse_loan":
    case "update_status":
      return { contract: at.registry, fn: call.fn, args: [bytes(call.loanId)] };
    case "settle":
      return { contract: at.swap, fn: call.fn, args: [saleValue(call.sale)] };
    case "deposit":
      return { contract: at.splitter, fn: call.fn, args: [bytes(call.loanId), i128(call.amount), bytes(call.reference)] };
    case "claim":
      return { contract: at.splitter, fn: call.fn, args: [bytes(call.loanId), address(call.owner)] };
    case "freeze":
    case "unfreeze":
      return { contract: call.token, fn: call.fn, args: [address(call.wallet)] };
    case "pause":
    case "unpause":
      return { contract: call.token, fn: call.fn, args: [address(call.caller)] };
    case "recover":
      return { contract: call.token, fn: call.fn, args: [address(call.oldWallet), address(call.newWallet)] };
    case "move_balance":
      return { contract: at.splitter, fn: call.fn, args: [bytes(call.loanId), address(call.oldWallet), address(call.newWallet)] };
  }
}

const authorized = ({ contract, fn, args }: Invocation, inside: Invocation[] = []): xdr.SorobanAuthorizedInvocation =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contract).toScAddress(), functionName: fn, args }),
    ),
    subInvocations: inside.map((next) => authorized(next)),
  });

/**
 * What the first signer agrees to, down to the last value. A seller also agrees
 * to the transfer of their units, which happens inside the sale.
 */
export function agreedTo(call: SharedCall, at: Contracts, token: string | null) {
  const root = invocation(call, at);
  if (call.fn !== "settle") return authorized(root);
  if (!token) throw new Error("A sale needs the loan's token.");
  const { seller, buyer, units } = call.sale;
  return authorized(root, [{ contract: token, fn: "transfer", args: [address(seller), address(buyer), i128(units)] }]);
}
