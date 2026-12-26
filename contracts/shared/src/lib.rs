#![no_std]
//! What the four contracts have in common: the loan's shape, the error codes and
//! the calls they make to each other.

use soroban_sdk::{contractclient, contracterror, contracttype, Address, BytesN, Env, IntoVal, MuxedAddress, Val, Vec};

pub const DAY: u64 = 24 * 60 * 60;
/// The smallest purchase, in units.
pub const SMALLEST_SALE: i128 = 100;
pub const MOST_OWNERS: u32 = 20;
/// The lender always keeps at least one unit in every ten.
pub const LENDER_KEEPS_ONE_IN: i128 = 10;

/// One list for every contract, so the app can turn a number into a sentence.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    // Loan registry
    NotApproved = 1,
    LoanExists = 2,
    LoanNotFound = 3,
    LoanAlreadyApproved = 4,
    BadTerms = 5,
    ContractsNotSet = 6,
    ContractsAlreadySet = 7,
    TooMuchRepaid = 8,
    // Loan token
    NotSupported = 20,
    TooManyOwners = 21,
    LenderMustKeepTenPercent = 22,
    NothingToRecover = 23,
    WalletFrozen = 24,
    // Swap
    LoanNotForSale = 40,
    SaleTooSmall = 41,
    BadPrice = 42,
    SameWallet = 43,
    SignatureTooOld = 44,
    AgreementUsed = 45,
    // Splitter
    ReferenceUsed = 60,
    BadAmount = 61,
    NothingToCollect = 62,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Active = 0,
    Late = 1,
    Default = 2,
    Repaid = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    /// One unit for each dollar lent.
    pub units: i128,
    /// One repayment in USDC, with 7 decimal places.
    pub repayment: i128,
    /// When each repayment still to come is due, earliest first.
    pub due_dates: Vec<u64>,
    /// Interest a year in hundredths of a percent. 14.5% is 1450.
    pub rate: u32,
    /// Repayments made before the loan came to Loaf.
    pub already_repaid: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Loan {
    pub lender: Address,
    pub terms: Terms,
    /// The fingerprint of the loan agreement.
    pub file: BytesN<32>,
    /// Set when the trustee approves the loan.
    pub token: Option<Address>,
    /// USDC repaid through the splitter so far.
    pub received: i128,
    /// The status when it was last saved. `status` works it out for right now.
    pub status: Status,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub trustee: Address,
    pub payment_company: Address,
    /// Where the 1% fee goes.
    pub treasury: Address,
    pub usdc: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Owner {
    pub wallet: Address,
    pub units: i128,
}

#[contractclient(name = "RegistryClient")]
pub trait Registry {
    fn config(e: Env) -> Config;
    /// The loan token, and the loan's status right now.
    fn market(e: Env, loan_id: BytesN<32>) -> (Address, Status);
    /// Adds a repayment to the loan's total and gives back its token.
    fn record_repayment(e: Env, loan_id: BytesN<32>, amount: i128) -> Address;
    fn is_approved(e: Env, wallet: Address) -> bool;
}

#[contractclient(name = "LoanTokenClient")]
pub trait LoanToken {
    fn transfer(e: Env, from: Address, to: MuxedAddress, amount: i128);
    fn owners(e: Env) -> Vec<Owner>;
    fn is_frozen(e: Env, user_address: Address) -> bool;
}

const LEDGERS_A_DAY: u32 = 17_280;

/// Keeps a contract and its settings from being archived.
pub fn keep_contract(e: &Env) {
    e.storage().instance().extend_ttl(30 * LEDGERS_A_DAY, 120 * LEDGERS_A_DAY);
}

/// Keeps one saved record from being archived.
pub fn keep<K: IntoVal<Env, Val>>(e: &Env, key: &K) {
    e.storage().persistent().extend_ttl(key, 30 * LEDGERS_A_DAY, 120 * LEDGERS_A_DAY);
}
