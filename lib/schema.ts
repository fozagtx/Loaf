/** Every table. The lock stops two servers that start together from making them twice. */
export const SCHEMA = `
select pg_advisory_xact_lock(7305241);

create table if not exists members (
  wallet text primary key,
  name text not null,
  role text not null check (role in ('lender', 'buyer')),
  status text not null check (status in ('waiting', 'approved', 'refused', 'removed')),
  reason text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  kind text not null check (kind in ('business', 'loan')),
  name text not null,
  bytes bytea not null,
  fingerprint text not null,
  created_at timestamptz not null default now()
);
create index if not exists files_owner on files (owner, kind);

create table if not exists loans (
  id text primary key,
  lender text not null references members (wallet),
  type text not null,
  secured_by text not null,
  units integer not null check (units > 0),
  rate integer not null,
  repayment bigint not null check (repayment > 0),
  every text not null check (every in ('month', 'fortnight', 'week')),
  first_due text not null,
  repayments integer not null,
  already_repaid integer not null,
  file uuid not null references files (id),
  fingerprint text not null,
  state text not null check (state in ('draft', 'checking', 'approved', 'refused')),
  reason text,
  checks text[] not null default '{}',
  token text,
  received bigint not null default 0,
  status text not null default 'active',
  paused boolean not null default false,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

-- A copy of who owns what on Stellar, so lists load without asking it.
create table if not exists owners (
  loan text not null references loans (id),
  wallet text not null,
  units integer not null,
  ready bigint not null default 0,
  frozen boolean not null default false,
  primary key (loan, wallet)
);
create index if not exists owners_wallet on owners (wallet);

create table if not exists listings (
  id uuid primary key default gen_random_uuid(),
  loan text not null references loans (id),
  seller text not null references members (wallet),
  units integer not null check (units >= 0),
  price bigint not null check (price >= 0),
  status text not null default 'open' check (status in ('open', 'sold', 'closed')),
  created_at timestamptz not null default now()
);
create unique index if not exists one_open_listing on listings (loan, seller) where status = 'open';

create table if not exists requests (
  id uuid primary key default gen_random_uuid(),
  buyer text not null references members (wallet),
  most_amount integer,
  least_rate integer,
  type text,
  every text,
  most_months integer,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists offers (
  id uuid primary key default gen_random_uuid(),
  listing uuid not null references listings (id),
  buyer text not null references members (wallet),
  units integer not null,
  price bigint not null,
  status text not null check (status in ('waiting', 'countered', 'accepted', 'refused', 'withdrawn', 'done')),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists offers_listing on offers (listing);
create index if not exists offers_buyer on offers (buyer);

create table if not exists agreements (
  offer uuid primary key references offers (id),
  text text not null,
  fingerprint text not null unique,
  sign_by timestamptz,
  seller_entry text,
  seller_signature text,
  seller_signed_at timestamptz,
  buyer_signed_at timestamptz,
  tx text,
  created_at timestamptz not null default now()
);

create table if not exists repayments (
  reference_code text primary key,
  loan text not null references loans (id),
  amount bigint not null,
  reference text not null,
  tx text not null,
  created_at timestamptz not null default now()
);
create index if not exists repayments_loan on repayments (loan);

create table if not exists claims (
  tx text primary key,
  loan text not null references loans (id),
  owner text not null,
  amount bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists claims_owner on claims (owner);

create table if not exists recoveries (
  id uuid primary key default gen_random_uuid(),
  loan text not null references loans (id),
  old_wallet text not null,
  new_wallet text not null,
  units_entry text,
  units_signature text,
  money_entry text,
  money_signature text,
  signed_until timestamptz,
  units_done boolean not null default false,
  money_done boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists one_open_recovery on recoveries (loan, old_wallet) where not (units_done and money_done);

-- Facts about the live contracts that never change, kept so each page doesn't ask Stellar again.
create table if not exists contract_facts (
  registry text primary key,
  facts jsonb not null
);
`;
