#![no_std]
//! Takes in each repayment and splits it between the people who own units at that moment.

use shared::{keep, keep_contract, Config, Error, LoanTokenClient, RegistryClient};
use soroban_sdk::{contract, contractevent, contractimpl, contracttype, panic_with_error, token::TokenClient, Address, BytesN, Env};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Repayment {
    pub loan_id: BytesN<32>,
    pub amount: i128,
    pub at: u64,
}

#[contracttype]
enum Key {
    Registry,
    /// What one owner can collect from one loan.
    Balance(BytesN<32>, Address),
    /// The tiny amount left over after the last split of a loan.
    Leftover(BytesN<32>),
    /// The fingerprint of a bank reference.
    Reference(BytesN<32>),
}

#[contractevent]
pub struct Deposited {
    #[topic]
    pub loan_id: BytesN<32>,
    #[topic]
    pub reference: BytesN<32>,
    pub amount: i128,
}

#[contractevent]
pub struct Claimed {
    #[topic]
    pub loan_id: BytesN<32>,
    #[topic]
    pub owner: Address,
    pub amount: i128,
}

#[contractevent]
pub struct BalanceMoved {
    #[topic]
    pub loan_id: BytesN<32>,
    pub old_wallet: Address,
    pub new_wallet: Address,
    pub amount: i128,
}

#[contract]
pub struct Splitter;

#[contractimpl]
impl Splitter {
    pub fn __constructor(e: &Env, registry: Address) {
        e.storage().instance().set(&Key::Registry, &registry);
    }

    /// Takes the USDC from the payment company and adds each owner's share to their balance.
    pub fn deposit(e: &Env, loan_id: BytesN<32>, amount: i128, reference: BytesN<32>) {
        let registry = registry(e);
        let Config { payment_company, usdc, .. } = registry.config();
        payment_company.require_auth();
        if amount <= 0 {
            panic_with_error!(e, Error::BadAmount);
        }
        let used = Key::Reference(reference.clone());
        if e.storage().persistent().has(&used) {
            panic_with_error!(e, Error::ReferenceUsed);
        }
        e.storage().persistent().set(&used, &Repayment { loan_id: loan_id.clone(), amount, at: e.ledger().timestamp() });
        keep(e, &used);

        let token = registry.record_repayment(&loan_id, &amount);
        TokenClient::new(e, &usdc).transfer(&payment_company, e.current_contract_address(), &amount);

        let owners = LoanTokenClient::new(e, &token).owners();
        let units: i128 = owners.iter().map(|o| o.units).sum();
        let leftover = Key::Leftover(loan_id.clone());
        let to_split = amount + e.storage().persistent().get::<_, i128>(&leftover).unwrap_or(0);
        let mut left = to_split;
        for owner in owners {
            let share = to_split * owner.units / units;
            left -= share;
            let key = Key::Balance(loan_id.clone(), owner.wallet);
            write(e, &key, read(e, &key) + share);
        }
        write(e, &leftover, left);
        Deposited { loan_id, reference, amount }.publish(e);
    }

    /// Sends an owner everything they can collect from one loan.
    pub fn claim(e: &Env, loan_id: BytesN<32>, owner: Address) -> i128 {
        owner.require_auth();
        let registry = registry(e);
        let (token, _) = registry.market(&loan_id);
        if LoanTokenClient::new(e, &token).is_frozen(&owner) {
            panic_with_error!(e, Error::WalletFrozen);
        }
        let amount = take(e, &loan_id, &owner);
        TokenClient::new(e, &registry.config().usdc).transfer(&e.current_contract_address(), &owner, &amount);
        Claimed { loan_id, owner, amount }.publish(e);
        amount
    }

    /// Moves uncollected USDC from a lost wallet to its owner's new one. The admin and the trustee both sign.
    pub fn move_balance(e: &Env, loan_id: BytesN<32>, old_wallet: Address, new_wallet: Address) -> i128 {
        let registry = registry(e);
        let Config { admin, trustee, .. } = registry.config();
        admin.require_auth();
        trustee.require_auth();
        if !registry.is_approved(&new_wallet) {
            panic_with_error!(e, Error::NotApproved);
        }
        let amount = take(e, &loan_id, &old_wallet);
        let key = Key::Balance(loan_id.clone(), new_wallet.clone());
        write(e, &key, read(e, &key) + amount);
        BalanceMoved { loan_id, old_wallet, new_wallet, amount }.publish(e);
        amount
    }

    /// What an owner can collect from one loan.
    pub fn balance(e: &Env, loan_id: BytesN<32>, owner: Address) -> i128 {
        read(e, &Key::Balance(loan_id, owner))
    }

    /// The repayment behind a bank reference, if it was used.
    pub fn repayment(e: &Env, reference: BytesN<32>) -> Option<Repayment> {
        e.storage().persistent().get(&Key::Reference(reference))
    }
}

fn registry(e: &Env) -> RegistryClient<'_> {
    keep_contract(e);
    RegistryClient::new(e, &e.storage().instance().get::<_, Address>(&Key::Registry).unwrap())
}

fn read(e: &Env, key: &Key) -> i128 {
    e.storage().persistent().get(key).unwrap_or(0)
}

fn write(e: &Env, key: &Key, amount: i128) {
    e.storage().persistent().set(key, &amount);
    keep(e, key);
}

/// Empties a balance and gives back what was in it.
fn take(e: &Env, loan_id: &BytesN<32>, owner: &Address) -> i128 {
    let key = Key::Balance(loan_id.clone(), owner.clone());
    let amount = read(e, &key);
    if amount == 0 {
        panic_with_error!(e, Error::NothingToCollect);
    }
    write(e, &key, 0);
    amount
}
