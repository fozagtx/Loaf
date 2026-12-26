#![no_std]
//! The units of one loan. A SEP-57 token on OpenZeppelin's `rwa` module.
//!
//! Units move only through the swap contract, between approved wallets. The token also keeps
//! its list of owners, so it can hold the loan to 20 owners and the lender to at least 10%.

use shared::{keep, keep_contract, Error, Owner, RegistryClient, LENDER_KEEPS_ONE_IN, MOST_OWNERS};
use soroban_sdk::{contract, contractimpl, contracttype, panic_with_error, Address, Env, MuxedAddress, String, Vec};
use stellar_contract_utils::pausable::{self, Pausable};
use stellar_tokens::{
    fungible::{
        emit_transfer,
        total_supply::{increase_total_supply, FungibleTotalSupply},
        Base, FungibleToken,
    },
    rwa::{emit_mint, emit_recovery_success, FromVerification, RWAToken, RWA},
};

#[contracttype]
enum Key {
    Admin,
    Trustee,
    Swap,
    Lender,
    Owners,
}

#[contract]
pub struct LoanToken;

#[contractimpl]
impl LoanToken {
    /// The registry calls this after it has checked that the lender is approved. It can't be asked
    /// again from here, because Soroban doesn't let a contract be called while it is still running.
    pub fn __constructor(
        e: &Env,
        registry: Address,
        admin: Address,
        trustee: Address,
        swap: Address,
        lender: Address,
        units: i128,
    ) {
        Base::set_metadata(e, 0, String::from_str(e, "Loaf loan units"), String::from_str(e, "SLICE"));
        RWA::set_identity_verifier(e, &registry);
        RWA::set_onchain_id(e, &registry);
        // The limits are checked in `transfer` below, so the token is its own rule book.
        RWA::set_compliance(e, &e.current_contract_address());
        let store = e.storage().instance();
        store.set(&Key::Admin, &admin);
        store.set(&Key::Trustee, &trustee);
        store.set(&Key::Swap, &swap);
        store.set(&Key::Lender, &lender);
        store.set(&Key::Owners, &Vec::from_array(e, [lender.clone()]));
        increase_total_supply(e, units);
        Base::update(e, None, Some(&lender), units);
        emit_mint(e, &lender, units);
        keep_contract(e);
    }

    /// Everyone who owns units, with the lender first until they are all sold or moved.
    pub fn owners(e: &Env) -> Vec<Owner> {
        let mut list = Vec::new(e);
        for wallet in owner_list(e) {
            let units = Base::balance(e, &wallet);
            list.push_back(Owner { wallet, units });
        }
        list
    }

    pub fn lender(e: &Env) -> Address {
        read(e, &Key::Lender)
    }

    pub fn freeze(e: &Env, wallet: Address) {
        Self::set_frozen(e, &wallet, true);
    }

    pub fn unfreeze(e: &Env, wallet: Address) {
        Self::set_frozen(e, &wallet, false);
    }

    /// Moves every unit from a lost wallet to its owner's new one. The admin and the trustee both sign.
    pub fn recover(e: &Env, old_wallet: Address, new_wallet: Address) -> i128 {
        read(e, &Key::Admin).require_auth();
        read(e, &Key::Trustee).require_auth();
        require_ready(e, &new_wallet);
        let units = Base::balance(e, &old_wallet);
        if units == 0 || old_wallet == new_wallet {
            panic_with_error!(e, Error::NothingToRecover);
        }
        move_units(e, &old_wallet, &new_wallet, units);
        if Self::lender(e) == old_wallet {
            e.storage().instance().set(&Key::Lender, &new_wallet);
        }
        emit_transfer(e, &old_wallet, &new_wallet, None, units);
        emit_recovery_success(e, &old_wallet, &new_wallet);
        units
    }

    fn set_frozen(e: &Env, wallet: &Address, frozen: bool) {
        read(e, &Key::Admin).require_auth();
        RWA::set_address_frozen(e, wallet, frozen);
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for LoanToken {
    type ContractType = RWA;

    /// Only the swap contract can move units, so every sale has a signed agreement behind it.
    fn transfer(e: &Env, from: Address, to: MuxedAddress, amount: i128) {
        read(e, &Key::Swap).require_auth();
        from.require_auth();
        let to = to.address();
        let (seller, buyer) = (RWA::account_snapshot(e, &from), RWA::account_snapshot(e, &to));
        // Not paused, nobody frozen, enough units, and both wallets approved.
        RWA::validate_transfer(e, &seller, &buyer, amount, FromVerification::Required);
        if from == Self::lender(e) && (seller.balance - amount) * LENDER_KEEPS_ONE_IN < Self::total_supply(e) {
            panic_with_error!(e, Error::LenderMustKeepTenPercent);
        }
        move_units(e, &from, &to, amount);
        emit_transfer(e, &from, &to, None, amount);
    }

    fn transfer_from(e: &Env, _spender: Address, _from: Address, _to: Address, _amount: i128) {
        refuse(e)
    }

    fn approve(e: &Env, _owner: Address, _spender: Address, _amount: i128, _live_until_ledger: u32) {
        refuse(e)
    }
}

#[contractimpl(contracttrait)]
impl FungibleTotalSupply for LoanToken {}

#[contractimpl(contracttrait)]
impl Pausable for LoanToken {
    fn pause(e: &Env, caller: Address) {
        require_admin(e, &caller);
        pausable::pause(e);
    }

    fn unpause(e: &Env, caller: Address) {
        require_admin(e, &caller);
        pausable::unpause(e);
    }
}

/// The rest of SEP-57. Loaf has no way to create, destroy or force units, so those calls are refused.
#[contractimpl(contracttrait)]
impl RWAToken for LoanToken {
    fn version(e: &Env) -> String {
        String::from_str(e, "1.0.0")
    }

    fn set_address_frozen(e: &Env, user_address: Address, freeze: bool, operator: Address) {
        require_admin(e, &operator);
        RWA::set_address_frozen(e, &user_address, freeze);
    }

    /// The same as `recover`, under its SEP-57 name.
    fn recover_balance(e: &Env, old_account: Address, new_account: Address, _operator: Address) -> bool {
        Self::recover(e, old_account, new_account) > 0
    }

    fn batch_transfer(e: &Env, _from: Address, _recipients: Vec<Address>, _amounts: Vec<i128>) {
        refuse(e)
    }

    fn forced_transfer(e: &Env, _from: Address, _to: Address, _amount: i128, _operator: Address) {
        refuse(e)
    }

    fn batch_forced_transfer(
        e: &Env,
        _from_list: Vec<Address>,
        _to_list: Vec<Address>,
        _amounts: Vec<i128>,
        _operator: Address,
    ) {
        refuse(e)
    }

    fn mint(e: &Env, _to: Address, _amount: i128, _operator: Address) {
        refuse(e)
    }

    fn batch_mint(e: &Env, _to_list: Vec<Address>, _amounts: Vec<i128>, _operator: Address) {
        refuse(e)
    }

    fn burn(e: &Env, _user_address: Address, _amount: i128, _operator: Address) {
        refuse(e)
    }

    fn batch_burn(e: &Env, _user_addresses: Vec<Address>, _amounts: Vec<i128>, _operator: Address) {
        refuse(e)
    }

    fn batch_set_address_frozen(e: &Env, _users: Vec<Address>, _freeze_list: Vec<bool>, _operator: Address) {
        refuse(e)
    }

    fn freeze_partial_tokens(e: &Env, _user_address: Address, _amount: i128, _operator: Address) {
        refuse(e)
    }

    fn batch_freeze_partial_tokens(e: &Env, _users: Vec<Address>, _amounts: Vec<i128>, _operator: Address) {
        refuse(e)
    }

    fn unfreeze_partial_tokens(e: &Env, _user_address: Address, _amount: i128, _operator: Address) {
        refuse(e)
    }

    fn batch_unfreeze_partial_tokens(e: &Env, _users: Vec<Address>, _amounts: Vec<i128>, _operator: Address) {
        refuse(e)
    }

    fn set_compliance(e: &Env, _compliance: Address, _operator: Address) {
        refuse(e)
    }

    fn set_identity_verifier(e: &Env, _identity_verifier: Address, _operator: Address) {
        refuse(e)
    }
}

fn refuse(e: &Env) -> ! {
    panic_with_error!(e, Error::NotSupported)
}

fn read(e: &Env, key: &Key) -> Address {
    e.storage().instance().get(key).unwrap()
}

fn owner_list(e: &Env) -> Vec<Address> {
    e.storage().instance().get(&Key::Owners).unwrap()
}

fn require_admin(e: &Env, caller: &Address) {
    let admin = read(e, &Key::Admin);
    if *caller != admin {
        panic_with_error!(e, Error::NotApproved);
    }
    admin.require_auth();
}

fn require_ready(e: &Env, wallet: &Address) {
    if !RegistryClient::new(e, &RWA::identity_verifier(e)).is_approved(wallet) {
        panic_with_error!(e, Error::NotApproved);
    }
    if RWA::is_frozen(e, wallet) {
        panic_with_error!(e, Error::WalletFrozen);
    }
}

/// Moves units and keeps the list of owners right. The checks happen before this.
fn move_units(e: &Env, from: &Address, to: &Address, units: i128) {
    Base::update(e, Some(from), Some(to), units);
    let mut owners = owner_list(e);
    if Base::balance(e, from) == 0 {
        if let Some(i) = owners.first_index_of(from) {
            owners.remove(i);
        }
    }
    if !owners.contains(to) {
        owners.push_back(to.clone());
    }
    if owners.len() > MOST_OWNERS {
        panic_with_error!(e, Error::TooManyOwners);
    }
    e.storage().instance().set(&Key::Owners, &owners);
    keep(e, &stellar_tokens::fungible::FungibleStorageKey::Balance(to.clone()));
    keep_contract(e);
}
