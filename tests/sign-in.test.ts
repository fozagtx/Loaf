import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { loginMessage, seal, signedBy, unseal } from "@/lib/stellar/sign-in";

const soon = new Date(Date.now() + 60_000);

describe("sealed notes", () => {
  it("open only with the same secret, for the same purpose, in time", () => {
    const note = seal("secret", "session", "GABC", soon);
    expect(unseal("secret", "session", note)).toBe("GABC");
    expect(unseal("other", "session", note)).toBeNull();
    expect(unseal("secret", "login", note)).toBeNull();
    expect(unseal("secret", "session", note, new Date(soon.getTime() + 1))).toBeNull();
    const forged = `${Buffer.from(JSON.stringify(["session", "GEVIL", soon.getTime()])).toString("base64url")}.${note.split(".")[1]}`;
    for (const bad of [undefined, "", "a.b", `${note}.x`, forged]) expect(unseal("secret", "session", bad)).toBeNull();
  });
});

describe("logging in", () => {
  const [me, other] = [Keypair.random(), Keypair.random()];
  const message = loginMessage("loaf.example", me.publicKey());

  it("accepts the wallet's own signature, in base64 or hex", () => {
    const signature = Buffer.from(me.signMessage(message));
    expect(signedBy(me.publicKey(), message, signature.toString("base64"))).toBe(true);
    expect(signedBy(me.publicKey(), message, signature.toString("hex"))).toBe(true);
  });

  it("refuses anyone else's, a changed message, and nonsense", () => {
    expect(signedBy(me.publicKey(), message, Buffer.from(other.signMessage(message)).toString("base64"))).toBe(false);
    expect(signedBy(me.publicKey(), `${message} `, Buffer.from(me.signMessage(message)).toString("base64"))).toBe(false);
    expect(signedBy(me.publicKey(), message, "hello")).toBe(false);
    expect(signedBy("not a wallet", message, "")).toBe(false);
  });
});
