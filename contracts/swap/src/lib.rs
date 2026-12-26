#![no_std]
//! Swaps units for USDC in one step. If any part fails, nothing moves.

use shared::{keep, keep_contract, Error, LoanTokenClient, RegistryClient, Status, DAY, SMALLEST_SALE};
use soroban_sdk::{contract, contractevent, contractimpl, contracttype, panic_with_error, token::TokenClient, Address, BytesN, Env, MuxedAddress};

/// The seller pays 1% of the price.
const FEE_ONE_IN: i128 = 100;

/// What both sides sign.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Sale {
    pub loan_id: BytesN<32>,
    pub seller: Address,
    pub buyer: Address,
    pub units: i128,
    /// USDC with 7 decimal places.
    pub price: i128,
    /// The fingerprint of the sale agreement.
    pub agreement: BytesN<32>,
    /// When the signatures stop working. At most 24 hours away.
    pub sign_by: u64,
}

#[contracttype]
enum Key {
    Registry,
    Sale(BytesN<32>),
}

#[contractevent]
pub struct Settled {
    #[topic]
    pub loan_id: BytesN<32>,
    #[topic]
    pub agreement: BytesN<32>,
    pub seller: Address,
    pub buyer: Address,
    pub units: i128,
    pub price: i128,
    pub fee: i128,
}

#[contract]
pub struct Swap;

#[contractimpl]
impl Swap {
    pub fn __constructor(e: &Env, registry: Address) {
        e.storage().instance().set(&Key::Registry, &registry);
    }

    /// Both signatures cover every part of the sale, so changing any of it cancels them.
    pub fn settle(e: &Env, sale: Sale) {
        // Soroban gives an unclear error when one wallet is asked to sign twice, so this comes first.
        if sale.seller == sale.buyer {
            panic_with_error!(e, Error::SameWallet);
        }
        sale.buyer.require_auth();
        sale.seller.require_auth();
        let key = Key::Sale(sale.agreement.clone());
        check(e, &sale, &key);

        let registry = RegistryClient::new(e, &e.storage().instance().get::<_, Address>(&Key::Registry).unwrap());
        let (token, status) = registry.market(&sale.loan_id);
        if !matches!(status, Status::Active | Status::Late) {
            panic_with_error!(e, Error::LoanNotForSale);
        }

        let config = registry.config();
        let fee = sale.price / FEE_ONE_IN;
        let usdc = TokenClient::new(e, &config.usdc);
        usdc.transfer(&sale.buyer, &sale.seller, &(sale.price - fee));
        if fee > 0 {
            usdc.transfer(&sale.buyer, &config.treasury, &fee);
        }
        LoanTokenClient::new(e, &token).transfer(&sale.seller, &MuxedAddress::from(&sale.buyer), &sale.units);

        e.storage().persistent().set(&key, &sale);
        keep(e, &key);
        keep_contract(e);
        let Sale { loan_id, seller, buyer, units, price, agreement, .. } = sale;
        Settled { loan_id, agreement, seller, buyer, units, price, fee }.publish(e);
    }

    /// The finished sale behind an agreement, if there is one.
    pub fn sale(e: &Env, agreement: BytesN<32>) -> Option<Sale> {
        e.storage().persistent().get(&Key::Sale(agreement))
    }
}

fn check(e: &Env, sale: &Sale, key: &Key) {
    let now = e.ledger().timestamp();
    let problem = if sale.units < SMALLEST_SALE {
        Error::SaleTooSmall
    } else if sale.price <= 0 {
        Error::BadPrice
    } else if sale.sign_by < now || sale.sign_by > now + DAY {
        Error::SignatureTooOld
    } else if e.storage().persistent().has(key) {
        Error::AgreementUsed
    } else {
        return;
    };
    panic_with_error!(e, problem)
}
