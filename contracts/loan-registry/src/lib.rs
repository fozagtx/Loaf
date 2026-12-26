#![no_std]
//! Keeps the list of approved wallets and of every loan: its terms, what has been repaid and its status.

use shared::{keep, keep_contract, Config, Error, Loan, Status, Terms, DAY};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, panic_with_error, Address, BytesN, ContractExecutable, Env, Vec,
};
use stellar_tokens::rwa::IdentityVerifier;

const LATE_AFTER: u64 = 5 * DAY;
const DEFAULT_AFTER: u64 = 90 * DAY;
const MOST_REPAYMENTS: u32 = 120;

#[contracttype]
enum Key {
    Config,
    TokenCode,
    /// The swap contract, then the splitter.
    Contracts,
    Member(Address),
    Loan(BytesN<32>),
}

#[contractevent]
pub struct MemberChanged {
    #[topic]
    pub wallet: Address,
    pub approved: bool,
}

#[contractevent]
pub struct LoanRegistered {
    #[topic]
    pub loan_id: BytesN<32>,
    pub lender: Address,
}

#[contractevent]
pub struct LoanApproved {
    #[topic]
    pub loan_id: BytesN<32>,
    pub token: Address,
}

#[contractevent]
pub struct LoanRefused {
    #[topic]
    pub loan_id: BytesN<32>,
}

#[contractevent]
pub struct StatusChanged {
    #[topic]
    pub loan_id: BytesN<32>,
    pub status: Status,
}

#[contract]
pub struct LoanRegistry;

#[contractimpl]
impl LoanRegistry {
    /// `token_code` is the fingerprint of the uploaded loan token contract.
    pub fn __constructor(e: &Env, config: Config, token_code: BytesN<32>) {
        e.storage().instance().set(&Key::Config, &config);
        e.storage().instance().set(&Key::TokenCode, &token_code);
    }

    /// Says which swap and splitter to trust. It works once, right after the contracts go live.
    pub fn set_contracts(e: &Env, swap: Address, splitter: Address) {
        Self::config(e).admin.require_auth();
        if e.storage().instance().has(&Key::Contracts) {
            panic_with_error!(e, Error::ContractsAlreadySet);
        }
        e.storage().instance().set(&Key::Contracts, &(swap, splitter));
    }

    // Members

    pub fn approve_member(e: &Env, wallet: Address) {
        Self::set_member(e, wallet, true);
    }

    pub fn remove_member(e: &Env, wallet: Address) {
        Self::set_member(e, wallet, false);
    }

    pub fn is_approved(e: &Env, wallet: Address) -> bool {
        e.storage().persistent().get(&Key::Member(wallet)).unwrap_or(false)
    }

    // Loans

    /// Saves a loan so the trustee can check it. The lender signs.
    pub fn register_loan(e: &Env, lender: Address, loan_id: BytesN<32>, terms: Terms, file: BytesN<32>) {
        lender.require_auth();
        Self::require_approved(e, &lender);
        let key = Key::Loan(loan_id.clone());
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, Error::LoanExists);
        }
        check_terms(e, &terms);
        let loan = Loan { lender: lender.clone(), terms, file, token: None, received: 0, status: Status::Active };
        save(e, &loan_id, &loan);
        LoanRegistered { loan_id, lender }.publish(e);
    }

    /// Creates the loan's token and gives every unit to the lender. The trustee signs.
    pub fn approve_loan(e: &Env, loan_id: BytesN<32>) -> Address {
        let config = Self::config(e);
        config.trustee.require_auth();
        let mut loan = Self::loan(e, loan_id.clone());
        if loan.token.is_some() {
            panic_with_error!(e, Error::LoanAlreadyApproved);
        }
        Self::require_approved(e, &loan.lender);
        let (swap, _) = contracts(e);
        let code: BytesN<32> = e.storage().instance().get(&Key::TokenCode).unwrap();
        let token = e.deployer().with_current_contract(loan_id.clone()).deploy_contract(
            ContractExecutable::Wasm(code),
            (e.current_contract_address(), config.admin, config.trustee, swap, loan.lender.clone(), loan.terms.units),
        );
        loan.token = Some(token.clone());
        save(e, &loan_id, &loan);
        LoanApproved { loan_id, token: token.clone() }.publish(e);
        token
    }

    /// Takes a loan that failed the check off the list, so it can be put right and sent again.
    pub fn refuse_loan(e: &Env, loan_id: BytesN<32>) {
        Self::config(e).trustee.require_auth();
        if Self::loan(e, loan_id.clone()).token.is_some() {
            panic_with_error!(e, Error::LoanAlreadyApproved);
        }
        e.storage().persistent().remove(&Key::Loan(loan_id.clone()));
        LoanRefused { loan_id }.publish(e);
    }

    /// Only the splitter calls this, when it takes in a repayment.
    pub fn record_repayment(e: &Env, loan_id: BytesN<32>, amount: i128) -> Address {
        contracts(e).1.require_auth();
        let mut loan = Self::loan(e, loan_id.clone());
        let token = loan.token.clone().unwrap_or_else(|| panic_with_error!(e, Error::LoanNotFound));
        loan.received += amount;
        if loan.received > loan.terms.repayment * loan.terms.due_dates.len() as i128 {
            panic_with_error!(e, Error::TooMuchRepaid);
        }
        refresh(e, &loan_id, &mut loan);
        save(e, &loan_id, &loan);
        token
    }

    /// Works out the status and saves it. Anyone can call this.
    pub fn update_status(e: &Env, loan_id: BytesN<32>) -> Status {
        let mut loan = Self::loan(e, loan_id.clone());
        if refresh(e, &loan_id, &mut loan) {
            save(e, &loan_id, &loan);
        }
        loan.status
    }

    // Reading

    pub fn config(e: &Env) -> Config {
        keep_contract(e);
        e.storage().instance().get(&Key::Config).unwrap()
    }

    /// The swap contract and the splitter.
    pub fn contracts(e: &Env) -> (Address, Address) {
        contracts(e)
    }

    pub fn loan(e: &Env, loan_id: BytesN<32>) -> Loan {
        e.storage().persistent().get(&Key::Loan(loan_id)).unwrap_or_else(|| panic_with_error!(e, Error::LoanNotFound))
    }

    /// The status right now, whatever was saved last.
    pub fn status(e: &Env, loan_id: BytesN<32>) -> Status {
        status_of(e, &Self::loan(e, loan_id))
    }

    /// What the swap needs: the loan's token and its status right now.
    pub fn market(e: &Env, loan_id: BytesN<32>) -> (Address, Status) {
        let loan = Self::loan(e, loan_id);
        let status = status_of(e, &loan);
        (loan.token.unwrap_or_else(|| panic_with_error!(e, Error::LoanNotFound)), status)
    }

    fn set_member(e: &Env, wallet: Address, approved: bool) {
        Self::config(e).admin.require_auth();
        let key = Key::Member(wallet.clone());
        e.storage().persistent().set(&key, &approved);
        keep(e, &key);
        MemberChanged { wallet, approved }.publish(e);
    }

    fn require_approved(e: &Env, wallet: &Address) {
        if !Self::is_approved(e, wallet.clone()) {
            panic_with_error!(e, Error::NotApproved);
        }
    }
}

/// The loan tokens ask this before units move.
#[contractimpl]
impl IdentityVerifier for LoanRegistry {
    fn verify_identity(e: &Env, account: &Address) {
        Self::require_approved(e, account);
    }

    /// Recovery is signed by the admin and the trustee, so no target is kept here.
    fn recovery_target(_e: &Env, _old_account: &Address) -> Option<Address> {
        None
    }

    fn set_claim_topics_and_issuers(e: &Env, _claim_topics_and_issuers: Address, _operator: Address) {
        panic_with_error!(e, Error::NotSupported)
    }

    /// The registry is its own list of approved wallets.
    fn claim_topics_and_issuers(e: &Env) -> Address {
        e.current_contract_address()
    }
}

fn contracts(e: &Env) -> (Address, Address) {
    e.storage().instance().get(&Key::Contracts).unwrap_or_else(|| panic_with_error!(e, Error::ContractsNotSet))
}

fn save(e: &Env, loan_id: &BytesN<32>, loan: &Loan) {
    let key = Key::Loan(loan_id.clone());
    e.storage().persistent().set(&key, loan);
    keep(e, &key);
}

fn check_terms(e: &Env, terms: &Terms) {
    let dates: &Vec<u64> = &terms.due_dates;
    let in_order = (1..dates.len()).all(|i| dates.get_unchecked(i - 1) < dates.get_unchecked(i));
    if terms.units <= 0 || terms.repayment <= 0 || dates.is_empty() || dates.len() > MOST_REPAYMENTS || !in_order {
        panic_with_error!(e, Error::BadTerms);
    }
}

/// Compares what has been repaid with what is due.
fn status_of(e: &Env, loan: &Loan) -> Status {
    let repayments = (loan.received / loan.terms.repayment) as u32;
    let Some(next_due) = loan.terms.due_dates.get(repayments) else {
        return Status::Repaid;
    };
    let overdue = e.ledger().timestamp().saturating_sub(next_due);
    if overdue > DEFAULT_AFTER {
        Status::Default
    } else if overdue > LATE_AFTER {
        Status::Late
    } else {
        Status::Active
    }
}

/// Puts the status right. True if it changed.
fn refresh(e: &Env, loan_id: &BytesN<32>, loan: &mut Loan) -> bool {
    let status = status_of(e, loan);
    let changed = status != loan.status;
    if changed {
        loan.status = status;
        StatusChanged { loan_id: loan_id.clone(), status }.publish(e);
    }
    changed
}
