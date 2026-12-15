# Small factories for tests. There are no fixtures: every tenant table sits
# behind row level security, and building the data inside Tenant.with is what
# keeps each test honest about which wedding it is talking about.
module Builders
  PASSWORD = "senha-de-teste".freeze

  def create_user(name: "Ana Souza", email: nil)
    @user_sequence = (@user_sequence || 0) + 1
    User.create!(name: name, email: email || "pessoa#{@user_sequence}-#{SecureRandom.hex(3)}@example.com",
      password: PASSWORD)
  end

  # A wedding with its owner. Returns [wedding, owner].
  def create_wedding(name: "Ana & Bruno", owner: nil, **attributes)
    owner ||= create_user
    wedding = Wedding.create!(name: name, **attributes)
    wedding.memberships.create!(user: owner, role: "owner")
    [ wedding, owner ]
  end

  def in_wedding(wedding, &)
    Tenant.with(wedding, &)
  end

  # The builders below must run inside in_wedding.

  def create_category(name: "Buffet")
    Category.create!(name: name)
  end

  def create_vendor(name: "Gauss Fotografia", category: nil)
    Vendor.create!(name: name, category: category)
  end

  def create_account(name: "Conta corrente", balance_cents: nil, **attributes)
    account = Account.create!(name: name, kind: "checking", **attributes)
    if balance_cents
      account.balance_snapshots.create!(observed_on: Date.current - 30, balance_cents: balance_cents)
    end
    account
  end

  # An investment inside an account, holding balance_cents since a month ago.
  def create_investment(account: nil, name: "Caixinha", balance_cents: nil, **attributes)
    investment = (account || create_account).investments.create!(name: name, **attributes)
    if balance_cents
      Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: balance_cents,
        occurred_on: Date.current - 30, through_account: false)
    end
    investment
  end

  def create_bill(description: "Aluguel", amount_cents: 1_800_00, first_due_on: Date.current, **attributes)
    Bill.create!(description: description, amount_cents: amount_cents, first_due_on: first_due_on, **attributes)
  end

  def create_contract(total_cents: 3_000_00, count: 3, first_due_on: Date.current + 10, vendor: nil, category: nil,
    description: "Contrato de teste")
    category ||= Category.first || create_category
    vendor ||= Vendor.first || create_vendor
    Contracts::Create.call(
      attributes: { vendor: vendor, category: category, description: description, total_cents: total_cents },
      schedule: { installment_count: count, first_due_on: first_due_on.iso8601 }
    )
  end

  def create_payment(account:, amount_cents:, allocations: [], paid_on: Date.current, **attributes)
    Payments::Record.create!(
      attributes: { account: account, amount_cents: amount_cents, paid_on: paid_on, payment_method: "pix",
                    **attributes },
      allocations: allocations.map { |(installment, cents)| { installment_id: installment.id, amount_cents: cents } }
    )
  end
end
