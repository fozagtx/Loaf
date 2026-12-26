//! Every rule in the plan's "Done when" list that a contract keeps.

use loan_registry::{LoanRegistry, LoanRegistryClient};
use shared::{Config, Error, Owner, Status, Terms, DAY};
use soroban_sdk::{
    contractclient,
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    xdr::ScErrorType,
    Address, BytesN, Env, IntoVal, InvokeError, MuxedAddress, Vec,
};
use splitter::{Splitter, SplitterClient};
use swap::{Sale, Swap, SwapClient};

const TOKEN: &[u8] = include_bytes!(env!("LOAN_TOKEN"));
const START: u64 = 1_800_000_000;
const MONTH: u64 = 30 * DAY;
const PAUSED: u32 = 1000;
const FROZEN: u32 = 302;

#[contractclient(name = "UnitsClient")]
#[allow(dead_code)]
trait Units {
    fn balance(e: Env, account: Address) -> i128;
    fn total_supply(e: Env) -> i128;
    fn owners(e: Env) -> Vec<Owner>;
    fn lender(e: Env) -> Address;
    fn freeze(e: Env, wallet: Address);
    fn unfreeze(e: Env, wallet: Address);
    fn pause(e: Env, caller: Address);
    fn unpause(e: Env, caller: Address);
    fn recover(e: Env, old_wallet: Address, new_wallet: Address) -> i128;
    fn transfer(e: Env, from: Address, to: MuxedAddress, amount: i128);
    fn mint(e: Env, to: Address, amount: i128, operator: Address);
    fn forced_transfer(e: Env, from: Address, to: Address, amount: i128, operator: Address);
}

const fn usdc(dollars: i128) -> i128 {
    dollars * 10_000_000
}

struct Market {
    e: Env,
    config: Config,
    registry: LoanRegistryClient<'static>,
    swap: SwapClient<'static>,
    splitter: SplitterClient<'static>,
    usdc: TokenClient<'static>,
    lender: Address,
    buyer: Address,
    loan_id: BytesN<32>,
    sales: core::cell::Cell<u8>,
}

/// The error number a contract gave.
fn code<T: core::fmt::Debug, C: core::fmt::Debug>(result: Result<Result<T, C>, Result<soroban_sdk::Error, InvokeError>>) -> u32 {
    match result {
        Err(Ok(error)) if error.is_type(ScErrorType::Contract) => error.get_code(),
        other => panic!("expected a contract error, got {other:?}"),
    }
}

impl Market {
    /// The worked example, with the loan approved and nothing sold.
    fn open() -> Self {
        let m = Self::empty();
        m.registry.register_loan(&m.lender, &m.loan_id, &m.terms(), &m.id(200));
        m.registry.approve_loan(&m.loan_id);
        m
    }

    fn empty() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(START);
        let new = || Address::generate(&e);
        let asset = e.register_stellar_asset_contract_v2(new());
        let config = Config { admin: new(), trustee: new(), payment_company: new(), treasury: new(), usdc: asset.address() };
        let code = e.deployer().upload_contract_wasm(TOKEN);
        let registry = e.register(LoanRegistry, (config.clone(), code));
        let swap = e.register(Swap, (registry.clone(),));
        let splitter = e.register(Splitter, (registry.clone(),));
        let m = Market {
            registry: LoanRegistryClient::new(&e, &registry),
            swap: SwapClient::new(&e, &swap),
            splitter: SplitterClient::new(&e, &splitter),
            usdc: TokenClient::new(&e, &config.usdc),
            lender: new(),
            buyer: new(),
            loan_id: BytesN::from_array(&e, &[7; 32]),
            sales: Default::default(),
            config,
            e,
        };
        m.registry.set_contracts(&swap, &splitter);
        m.registry.approve_member(&m.lender);
        m.registry.approve_member(&m.buyer);
        m.fund(&m.buyer, 19_600);
        m.fund(&m.config.payment_company, 54_000);
        m
    }

    fn terms(&self) -> Terms {
        Terms {
            units: 50_000,
            repayment: usdc(4_500),
            due_dates: Vec::from_iter(&self.e, (1..=12).map(|i| START + i * MONTH)),
            rate: 1450,
            already_repaid: 0,
        }
    }

    fn id(&self, n: u8) -> BytesN<32> {
        BytesN::from_array(&self.e, &[n; 32])
    }

    fn fund(&self, wallet: &Address, dollars: i128) {
        StellarAssetClient::new(&self.e, &self.config.usdc).mint(wallet, &usdc(dollars));
    }

    fn units(&self) -> UnitsClient<'static> {
        UnitsClient::new(&self.e, &self.registry.loan(&self.loan_id).token.unwrap())
    }

    /// A sale both sides agreed to, with its own agreement.
    fn sale(&self, seller: &Address, buyer: &Address, units: i128, dollars: i128) -> Sale {
        self.sales.set(self.sales.get() + 1);
        Sale {
            loan_id: self.loan_id.clone(),
            seller: seller.clone(),
            buyer: buyer.clone(),
            units,
            price: usdc(dollars),
            agreement: self.id(self.sales.get()),
            sign_by: self.e.ledger().timestamp() + DAY,
        }
    }

    fn worked_example(&self) -> Sale {
        self.sale(&self.lender, &self.buyer, 20_000, 19_600)
    }

    fn repay(&self, reference: u8) {
        self.splitter.deposit(&self.loan_id, &usdc(4_500), &self.id(reference));
    }

    /// Someone new, approved and with money.
    fn member(&self, dollars: i128) -> Address {
        let wallet = Address::generate(&self.e);
        self.registry.approve_member(&wallet);
        self.fund(&wallet, dollars);
        wallet
    }

    /// Checks that a refused sale left everything where it was.
    fn nothing_moved(&self) {
        assert_eq!(self.units().balance(&self.lender), 50_000);
        assert_eq!(self.units().balance(&self.buyer), 0);
        assert_eq!(self.usdc.balance(&self.lender), 0);
        assert_eq!(self.usdc.balance(&self.config.treasury), 0);
    }
}

#[test]
fn the_worked_example_runs_from_start_to_finish() {
    let m = Market::open();
    m.swap.settle(&m.worked_example());
    assert_eq!(m.usdc.balance(&m.lender), usdc(19_404));
    assert_eq!(m.usdc.balance(&m.config.treasury), usdc(196));
    assert_eq!(m.usdc.balance(&m.buyer), 0);
    assert_eq!(m.units().balance(&m.buyer), 20_000);
    assert_eq!(m.units().balance(&m.lender), 30_000);
    assert_eq!(m.units().total_supply(), 50_000);

    m.repay(100);
    assert_eq!(m.splitter.balance(&m.loan_id, &m.lender), usdc(2_700));
    assert_eq!(m.splitter.balance(&m.loan_id, &m.buyer), usdc(1_800));
    assert_eq!(m.splitter.claim(&m.loan_id, &m.buyer), usdc(1_800));
    assert_eq!(code(m.splitter.try_claim(&m.loan_id, &m.buyer)), Error::NothingToCollect as u32);

    for reference in 101..112 {
        assert_eq!(m.registry.status(&m.loan_id), Status::Active);
        m.repay(reference);
        m.splitter.claim(&m.loan_id, &m.buyer);
    }
    assert_eq!(m.usdc.balance(&m.buyer), usdc(21_600));
    assert_eq!(m.registry.status(&m.loan_id), Status::Repaid);
    assert_eq!(m.registry.loan(&m.loan_id).status, Status::Repaid);
    assert_eq!(m.splitter.claim(&m.loan_id, &m.lender), usdc(32_400));
    assert_eq!(m.usdc.balance(&m.splitter.address), 0);

    // A repaid loan takes no more money and can't be sold.
    assert_eq!(code(m.splitter.try_deposit(&m.loan_id, &1, &m.id(150))), Error::TooMuchRepaid as u32);
    let late_sale = m.sale(&m.buyer, &m.member(100), 100, 1);
    assert_eq!(code(m.swap.try_settle(&late_sale)), Error::LoanNotForSale as u32);
}

#[test]
fn nothing_moves_when_the_buyer_has_too_little_usdc() {
    let m = Market::open();
    let sale = m.sale(&m.lender, &m.buyer, 20_000, 19_601);
    assert!(m.swap.try_settle(&sale).is_err());
    m.nothing_moved();
    assert_eq!(m.usdc.balance(&m.buyer), usdc(19_600));
    assert_eq!(m.swap.sale(&sale.agreement), None);
}

#[test]
fn a_wallet_that_isnt_approved_cant_receive_units() {
    let m = Market::open();
    m.registry.remove_member(&m.buyer);
    assert_eq!(code(m.swap.try_settle(&m.worked_example())), Error::NotApproved as u32);
    m.nothing_moved();
}

#[test]
fn an_unapproved_lender_cant_register_a_loan() {
    let m = Market::empty();
    let stranger = Address::generate(&m.e);
    let result = m.registry.try_register_loan(&stranger, &m.loan_id, &m.terms(), &m.id(200));
    assert_eq!(code(result), Error::NotApproved as u32);
}

#[test]
fn the_same_loan_cant_be_registered_twice() {
    let m = Market::open();
    let other = m.member(0);
    let result = m.registry.try_register_loan(&other, &m.loan_id, &m.terms(), &m.id(201));
    assert_eq!(code(result), Error::LoanExists as u32);
    assert_eq!(code(m.registry.try_approve_loan(&m.loan_id)), Error::LoanAlreadyApproved as u32);
    assert_eq!(code(m.registry.try_refuse_loan(&m.loan_id)), Error::LoanAlreadyApproved as u32);
}

#[test]
fn a_refused_loan_can_be_put_right_and_sent_again() {
    let m = Market::empty();
    m.registry.register_loan(&m.lender, &m.loan_id, &m.terms(), &m.id(200));
    m.registry.refuse_loan(&m.loan_id);
    m.registry.register_loan(&m.lender, &m.loan_id, &m.terms(), &m.id(201));
    assert_eq!(m.registry.loan(&m.loan_id).file, m.id(201));
}

#[test]
fn terms_have_to_make_sense() {
    let m = Market::empty();
    let good = m.terms();
    let mut out_of_order = good.due_dates.clone();
    out_of_order.push_back(START);
    for bad in [
        Terms { units: 0, ..good.clone() },
        Terms { repayment: 0, ..good.clone() },
        Terms { due_dates: Vec::new(&m.e), ..good.clone() },
        Terms { due_dates: out_of_order, ..good },
    ] {
        assert_eq!(code(m.registry.try_register_loan(&m.lender, &m.loan_id, &bad, &m.id(200))), Error::BadTerms as u32);
    }
}

#[test]
fn a_bank_reference_works_once() {
    let m = Market::open();
    m.repay(100);
    let result = m.splitter.try_deposit(&m.loan_id, &usdc(4_500), &m.id(100));
    assert_eq!(code(result), Error::ReferenceUsed as u32);
    assert_eq!(m.registry.loan(&m.loan_id).received, usdc(4_500));
    assert_eq!(m.splitter.repayment(&m.id(100)).unwrap().amount, usdc(4_500));
}

#[test]
fn the_lender_keeps_at_least_ten_percent() {
    let m = Market::open();
    m.fund(&m.buyer, 100_000);
    let too_much = m.sale(&m.lender, &m.buyer, 45_001, 45_000);
    assert_eq!(code(m.swap.try_settle(&too_much)), Error::LenderMustKeepTenPercent as u32);
    m.nothing_moved();
    m.swap.settle(&m.sale(&m.lender, &m.buyer, 45_000, 45_000));
    // Everyone else can sell all they have.
    let next = m.member(50_000);
    m.swap.settle(&m.sale(&m.buyer, &next, 45_000, 45_000));
    let owners: std::vec::Vec<_> = m.units().owners().iter().map(|o| (o.wallet, o.units)).collect();
    assert_eq!(owners, [(m.lender.clone(), 5_000), (next, 45_000)]);
}

#[test]
fn a_loan_has_twenty_owners_at_most() {
    let m = Market::open();
    for _ in 0..19 {
        m.swap.settle(&m.sale(&m.lender, &m.member(100), 100, 100));
    }
    assert_eq!(m.units().owners().len(), 20);
    let one_more = m.member(100);
    assert_eq!(code(m.swap.try_settle(&m.sale(&m.lender, &one_more, 100, 100))), Error::TooManyOwners as u32);
    assert_eq!(m.units().balance(&one_more), 0);
    // An owner who sells everything makes room, and a full loan still splits exactly.
    let leaving = m.units().owners().get(5).unwrap().wallet;
    m.swap.settle(&m.sale(&leaving, &one_more, 100, 100));
    assert_eq!(m.units().owners().len(), 20);
    m.repay(100);
    let shared: i128 = m.units().owners().iter().map(|o| m.splitter.balance(&m.loan_id, &o.wallet)).sum();
    assert_eq!(shared, usdc(4_500));
}

#[test]
fn a_loan_is_late_after_5_days_and_in_default_after_90() {
    let m = Market::open();
    let due = START + MONTH;
    for (now, status) in [
        (due, Status::Active),
        (due + 5 * DAY, Status::Active),
        (due + 5 * DAY + 1, Status::Late),
        (due + 90 * DAY, Status::Late),
        (due + 90 * DAY + 1, Status::Default),
    ] {
        m.e.ledger().set_timestamp(now);
        assert_eq!(m.registry.status(&m.loan_id), status);
        assert_eq!(m.registry.update_status(&m.loan_id), status);
        assert_eq!(m.registry.loan(&m.loan_id).status, status);
    }
}

#[test]
fn a_late_loan_can_be_sold_and_one_in_default_cant() {
    let m = Market::open();
    m.e.ledger().set_timestamp(START + MONTH + 91 * DAY);
    // Nobody has called update_status, and the swap still notices.
    assert_eq!(m.registry.loan(&m.loan_id).status, Status::Active);
    assert_eq!(code(m.swap.try_settle(&m.worked_example())), Error::LoanNotForSale as u32);
    m.nothing_moved();
    m.repay(100); // The next one is now 61 days overdue.
    assert_eq!(m.registry.status(&m.loan_id), Status::Late);
    m.swap.settle(&m.worked_example());
}

#[test]
fn a_frozen_wallet_cant_sell_or_collect() {
    let m = Market::open();
    m.swap.settle(&m.worked_example());
    m.repay(100);
    let next = m.member(1_000);
    m.units().freeze(&m.buyer);
    assert_eq!(code(m.swap.try_settle(&m.sale(&m.buyer, &next, 1_000, 1_000))), FROZEN);
    assert_eq!(code(m.splitter.try_claim(&m.loan_id, &m.buyer)), Error::WalletFrozen as u32);
    m.units().unfreeze(&m.buyer);
    m.swap.settle(&m.sale(&m.buyer, &next, 1_000, 1_000));
    assert_eq!(m.splitter.claim(&m.loan_id, &m.buyer), usdc(1_800));
}

#[test]
fn a_paused_loan_cant_be_sold() {
    let m = Market::open();
    m.units().pause(&m.config.admin);
    assert_eq!(code(m.swap.try_settle(&m.worked_example())), PAUSED);
    m.units().unpause(&m.config.admin);
    m.swap.settle(&m.worked_example());
}

#[test]
fn recovery_moves_units_and_usdc_to_the_new_wallet() {
    let m = Market::open();
    m.swap.settle(&m.worked_example());
    m.repay(100);
    let units = m.units();
    units.freeze(&m.buyer);
    let new_wallet = Address::generate(&m.e);
    assert_eq!(code(units.try_recover(&m.buyer, &new_wallet)), Error::NotApproved as u32);
    m.registry.approve_member(&new_wallet);
    assert_eq!(units.recover(&m.buyer, &new_wallet), 20_000);
    assert_eq!(m.splitter.move_balance(&m.loan_id, &m.buyer, &new_wallet), usdc(1_800));
    assert_eq!(units.balance(&m.buyer), 0);
    assert_eq!(units.owners().len(), 2);
    assert_eq!(m.splitter.claim(&m.loan_id, &new_wallet), usdc(1_800));
}

#[test]
fn a_recovered_lender_still_keeps_ten_percent() {
    let m = Market::open();
    m.fund(&m.buyer, 100_000);
    let new_wallet = m.member(0);
    m.units().recover(&m.lender, &new_wallet);
    assert_eq!(m.units().lender(), new_wallet);
    let sale = m.sale(&new_wallet, &m.buyer, 45_001, 45_000);
    assert_eq!(code(m.swap.try_settle(&sale)), Error::LenderMustKeepTenPercent as u32);
}

/// Only the wallets named here sign.
fn signed_by(m: &Market, wallets: &[&Address], contract: &Address, call: &'static str, args: Vec<soroban_sdk::Val>) {
    let invoke = MockAuthInvoke { contract, fn_name: call, args, sub_invokes: &[] };
    let auths: std::vec::Vec<_> = wallets.iter().map(|address| MockAuth { address, invoke: &invoke }).collect();
    m.e.mock_auths(&auths);
}

#[test]
fn recovery_needs_both_the_admin_and_the_trustee() {
    let m = Market::open();
    m.swap.settle(&m.worked_example());
    m.repay(100);
    let new_wallet = m.member(0);
    let units = m.units();
    let Config { admin, trustee, .. } = m.config.clone();
    let (moving, collecting) =
        ((&m.buyer, &new_wallet).into_val(&m.e), (&m.loan_id, &m.buyer, &new_wallet).into_val(&m.e));
    let (moving, collecting): (Vec<_>, Vec<_>) = (moving, collecting);
    for one in [&admin, &trustee] {
        signed_by(&m, &[one], &units.address, "recover", moving.clone());
        assert!(units.try_recover(&m.buyer, &new_wallet).is_err());
        signed_by(&m, &[one], &m.splitter.address, "move_balance", collecting.clone());
        assert!(m.splitter.try_move_balance(&m.loan_id, &m.buyer, &new_wallet).is_err());
    }
    assert_eq!(units.balance(&m.buyer), 20_000);
    signed_by(&m, &[&admin, &trustee], &units.address, "recover", moving);
    assert_eq!(units.recover(&m.buyer, &new_wallet), 20_000);
    signed_by(&m, &[&admin, &trustee], &m.splitter.address, "move_balance", collecting);
    assert_eq!(m.splitter.move_balance(&m.loan_id, &m.buyer, &new_wallet), usdc(1_800));
}

#[test]
fn a_sale_needs_both_signatures_on_the_same_terms() {
    let m = Market::open();
    let sale = m.worked_example();
    let units = m.units().address;
    let changed = Sale { price: usdc(1), ..sale.clone() };
    let pay = |to: &Address, dollars: i128| -> Vec<soroban_sdk::Val> { (&m.buyer, to, usdc(dollars)).into_val(&m.e) };
    let buyer_pays = [
        MockAuthInvoke { contract: &m.config.usdc, fn_name: "transfer", args: pay(&m.lender, 19_404), sub_invokes: &[] },
        MockAuthInvoke { contract: &m.config.usdc, fn_name: "transfer", args: pay(&m.config.treasury, 196), sub_invokes: &[] },
    ];
    let seller_gives = [MockAuthInvoke {
        contract: &units,
        fn_name: "transfer",
        args: (&m.lender, &m.buyer, 20_000_i128).into_val(&m.e),
        sub_invokes: &[],
    }];
    let settle = |sale: &Sale, sub_invokes| MockAuthInvoke {
        contract: &m.swap.address,
        fn_name: "settle",
        args: (sale,).into_val(&m.e),
        sub_invokes,
    };
    let (buyer, seller, other) = (settle(&sale, &buyer_pays), settle(&sale, &seller_gives), settle(&changed, &seller_gives));
    let from = |address, invoke| MockAuth { address, invoke };

    m.e.mock_auths(&[from(&m.buyer, &buyer)]);
    assert!(m.swap.try_settle(&sale).is_err());
    m.e.mock_auths(&[from(&m.lender, &seller)]);
    assert!(m.swap.try_settle(&sale).is_err());
    m.e.mock_auths(&[from(&m.buyer, &buyer), from(&m.lender, &other)]);
    assert!(m.swap.try_settle(&sale).is_err());
    m.nothing_moved();
    m.e.mock_auths(&[from(&m.buyer, &buyer), from(&m.lender, &seller)]);
    m.swap.settle(&sale);
    assert_eq!(m.units().balance(&m.buyer), 20_000);
}

#[test]
fn signatures_stop_working_after_24_hours() {
    let m = Market::open();
    let sale = m.worked_example();
    m.e.ledger().set_timestamp(START + DAY + 1);
    assert_eq!(code(m.swap.try_settle(&sale)), Error::SignatureTooOld as u32);
    let far_away = Sale { sign_by: START + 3 * DAY, ..sale };
    assert_eq!(code(m.swap.try_settle(&far_away)), Error::SignatureTooOld as u32);
    m.nothing_moved();
}

#[test]
fn small_free_and_repeated_sales_are_refused() {
    let m = Market::open();
    assert_eq!(code(m.swap.try_settle(&m.sale(&m.lender, &m.buyer, 99, 99))), Error::SaleTooSmall as u32);
    assert_eq!(code(m.swap.try_settle(&m.sale(&m.lender, &m.buyer, 100, 0))), Error::BadPrice as u32);
    assert_eq!(code(m.swap.try_settle(&m.sale(&m.lender, &m.lender, 100, 100))), Error::SameWallet as u32);
    let sale = m.sale(&m.lender, &m.buyer, 100, 100);
    m.swap.settle(&sale);
    assert_eq!(code(m.swap.try_settle(&sale)), Error::AgreementUsed as u32);
}

#[test]
fn units_move_only_through_the_swap() {
    let m = Market::open();
    let units = m.units();
    let args = (&m.lender, &m.buyer, 100_i128).into_val(&m.e);
    signed_by(&m, &[&m.lender], &units.address, "transfer", args);
    assert!(units.try_transfer(&m.lender, &MuxedAddress::from(&m.buyer), &100).is_err());
    m.e.mock_all_auths();
    assert_eq!(code(units.try_mint(&m.buyer, &100, &m.config.admin)), Error::NotSupported as u32);
    let forced = units.try_forced_transfer(&m.lender, &m.buyer, &100, &m.config.admin);
    assert_eq!(code(forced), Error::NotSupported as u32);
    m.nothing_moved();
}

#[test]
fn a_share_is_fixed_when_the_repayment_arrives() {
    let m = Market::open();
    m.repay(100);
    m.swap.settle(&m.worked_example());
    assert_eq!(m.splitter.balance(&m.loan_id, &m.lender), usdc(4_500));
    assert_eq!(m.splitter.balance(&m.loan_id, &m.buyer), 0);
}

#[test]
fn what_rounding_leaves_goes_into_the_next_repayment() {
    let m = Market::open();
    m.swap.settle(&m.sale(&m.lender, &m.buyer, 16_667, 100));
    let owned = |wallet| m.splitter.balance(&m.loan_id, wallet);
    m.splitter.deposit(&m.loan_id, &10, &m.id(100));
    // 10 × 33,333 ÷ 50,000 = 6.67 and 10 × 16,667 ÷ 50,000 = 3.33, so 1 is left over.
    assert_eq!((owned(&m.lender), owned(&m.buyer)), (6, 3));
    m.splitter.deposit(&m.loan_id, &2, &m.id(101));
    // 3 to split: 1.99998 and 1.00002.
    assert_eq!((owned(&m.lender), owned(&m.buyer)), (7, 4));
    assert_eq!(m.usdc.balance(&m.splitter.address), 12);
}

#[test]
fn the_trusted_contracts_are_set_once() {
    let m = Market::empty();
    let other = Address::generate(&m.e);
    assert_eq!(code(m.registry.try_set_contracts(&other, &other)), Error::ContractsAlreadySet as u32);
}

#[test]
fn only_the_splitter_records_repayments() {
    let m = Market::open();
    m.e.set_auths(&[]);
    assert!(m.registry.try_record_repayment(&m.loan_id, &usdc(4_500)).is_err());
    assert!(m.splitter.try_deposit(&m.loan_id, &usdc(4_500), &m.id(100)).is_err());
    assert!(m.registry.try_approve_member(&m.buyer).is_err());
    assert!(m.registry.try_approve_loan(&m.loan_id).is_err());
    assert!(m.units().try_freeze(&m.buyer).is_err());
    assert_eq!(m.registry.loan(&m.loan_id).received, 0);
}
