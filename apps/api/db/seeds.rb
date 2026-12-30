# Demo data for development: one couple, a budget, vendors with contracts in
# different states (paid, partial, overdue, future), accounts with an
# investment inside, and the bills of the month.
#
#   docker compose run --rm api bin/rails db:seed
#
# Idempotent: running it again changes nothing. Never runs in production.
return if Rails.env.production?

# Development-only credentials for the demo account.
DEMO_EMAIL = "ana@example.com".freeze
DEMO_PASSWORD = "casamento123".freeze

return if User.exists?(email: DEMO_EMAIL)

today = Date.current
user = User.create!(name: "Ana Souza", email: DEMO_EMAIL, password: DEMO_PASSWORD)
partner = User.create!(name: "Bruno Lima", email: "bruno@example.com", password: DEMO_PASSWORD)
wedding = Wedding.create!(
  name: "Ana & Bruno", wedding_date: today >> 10, manual_cdi_annual_bps: 1_400,
  public_enabled: true, public_headline: "Vamos casar!",
  public_message: "Estamos muito felizes em dividir esse dia com você. Confirme sua presença com o código do convite.",
  venue_name: "Casarão do Paraíso", venue_address: "Estrada das Flores, 1200 — Campinas, SP",
  ceremony_at: (today >> 10).in_time_zone.change(hour: 16)
)
# The couple administers the wedding together, and each brings a salary.
wedding.memberships.create!(user: user, role: "owner", monthly_salary_cents: 8_200_00)
wedding.memberships.create!(user: partner, role: "owner", monthly_salary_cents: 6_900_00)

Current.user = user
Tenant.with(wedding) do
  categories = %w[Espaço Buffet Fotografia Decoração Música Trajes].index_with { |name| Category.create!(name: name) }
  {
    "Espaço" => [ [ "Aluguel do casarão", 18_000_00 ] ],
    "Buffet" => [ [ "Jantar para 120 pessoas", 30_000_00 ], [ "Bolo e doces", 4_000_00 ] ],
    "Fotografia" => [ [ "Foto e vídeo", 6_000_00 ] ],
    "Decoração" => [ [ "Flores", 5_000_00 ], [ "Iluminação", 2_500_00 ] ],
    "Música" => [ [ "Banda", 5_000_00 ] ],
    "Trajes" => [ [ "Vestido e terno", 7_000_00 ] ]
  }.each do |category_name, lines|
    lines.each { |(description, cents)| categories[category_name].budget_lines.create!(description:, planned_cents: cents) }
  end

  checking = Account.create!(name: "Conta corrente", kind: "checking", institution: "Banco do Brasil")
  nubank = Account.create!(name: "Nubank", kind: "checking", institution: "Nubank")
  checking.balance_snapshots.create!(observed_on: today << 4, balance_cents: 9_000_00, note: "Saldo inicial")
  nubank.balance_snapshots.create!(observed_on: today << 4, balance_cents: 4_000_00, note: "Saldo inicial")

  # The savings live inside the Nubank account, as an investment of their own.
  reserve = nubank.investments.create!(
    name: "Caixinha do casamento", kind: "cdb", yield_kind: "cdi_percent", yield_rate_bps: 10_000,
    monthly_contribution_cents: 3_500_00
  )
  Investments::Ledger.move!(
    investment: reserve, kind: "deposit", amount_cents: 22_000_00, occurred_on: today << 4,
    description: "Valor inicial", through_account: false
  )
  3.times do |index|
    Investments::Ledger.move!(
      investment: reserve, kind: "deposit", amount_cents: 3_500_00, occurred_on: (today << (3 - index)),
      description: "Aporte mensal", through_account: false
    )
  end
  Investments::Ledger.set_value!(investment: reserve, value_cents: 33_480_00, observed_on: today - 2)

  venue = Vendor.create!(name: "Casarão do Paraíso", category: categories["Espaço"], phone: "(19) 3333-0000")
  photographer = Vendor.create!(name: "Gauss Fotografia", category: categories["Fotografia"], email: "contato@gauss.example")
  buffet = Vendor.create!(name: "Sabor & Arte Buffet", category: categories["Buffet"])
  florist = Vendor.create!(name: "Ateliê das Flores", category: categories["Decoração"])
  # Still being compared: one quote under the budget of the category, one over it.
  Vendor.create!(name: "DJ Lume", category: categories["Música"], phone: "(19) 98888-0000", quoted_cents: 3_800_00)
  Vendor.create!(name: "Banda Aurora", category: categories["Música"], contact_name: "Lia",
    email: "lia@aurora.example", quoted_cents: 5_600_00)

  venue_contract = Contracts::Create.call(
    attributes: { vendor: venue, category: categories["Espaço"], description: "Locação do casarão",
                  total_cents: 17_500_00, signed_on: today << 4 },
    schedule: { installment_count: 10, first_due_on: (today << 3).iso8601 }
  )
  photo_contract = Contracts::Create.call(
    attributes: { vendor: photographer, category: categories["Fotografia"], description: "Cobertura de foto e vídeo",
                  total_cents: 6_900_00, signed_on: today << 2 },
    schedule: { installments: [
      { amount_cents: 2_100_00, due_on: (today << 2).iso8601 },
      { amount_cents: 2_400_00, due_on: (today - 5).iso8601 },
      { amount_cents: 2_400_00, due_on: (today >> 3).iso8601 }
    ] }
  )
  Contracts::Create.call(
    attributes: { vendor: buffet, category: categories["Buffet"], description: "Jantar para 120 convidados",
                  total_cents: 28_500_00, signed_on: today << 1 },
    schedule: { installment_count: 8, first_due_on: (today + 4).iso8601 }
  )
  Contracts::Create.call(
    attributes: { vendor: florist, category: categories["Decoração"], description: "Flores da cerimônia e da festa",
                  total_cents: 5_800_00, signed_on: today << 1 },
    schedule: { installment_count: 4, first_due_on: (today >> 1).iso8601, interval_months: 2 }
  )

  # One transfer settling three installments of the venue at once.
  first_three = venue_contract.installments.first(3)
  Payments::Record.create!(
    attributes: { account: checking, paid_on: today << 1, amount_cents: first_three.sum(&:amount_cents),
                  payment_method: "pix", description: "Casarão — três parcelas de uma vez" },
    allocations: first_three.map { |installment| { installment_id: installment.id, amount_cents: installment.amount_cents } }
  )
  # The photographer's first installment, and half of the second.
  first, second = photo_contract.installments.first(2)
  Payments::Record.create!(
    attributes: { account: checking, paid_on: today << 2, amount_cents: first.amount_cents, payment_method: "pix",
                  description: "Gauss — entrada" },
    allocations: [ { installment_id: first.id, amount_cents: first.amount_cents } ]
  )
  Payments::Record.create!(
    attributes: { account: checking, paid_on: today - 6, amount_cents: 1_200_00, payment_method: "boleto",
                  description: "Gauss — parte da segunda parcela" },
    allocations: [ { installment_id: second.id, amount_cents: 1_200_00 } ]
  )
  # A direct expense with no contract behind it.
  Payments::Record.create!(
    attributes: { account: checking, paid_on: today - 10, amount_cents: 380_00, payment_method: "card",
                  category: categories["Trajes"], description: "Prova do vestido" },
    allocations: []
  )

  # The month outside the wedding: what the couple pays to live.
  # Besides the two salaries: a room rented out.
  wedding.update!(other_income_cents: 700_00)
  due_day = ->(day) { Date.new(today.year, today.month, day) << 3 }
  rent = Bill.create!(description: "Aluguel", category: "housing", amount_cents: 2_400_00, first_due_on: due_day.(5))
  Bill.create!(description: "Condomínio", category: "housing", amount_cents: 620_00, first_due_on: due_day.(10))
  energy = Bill.create!(description: "Luz", category: "utilities", amount_cents: 210_00, first_due_on: due_day.(12))
  Bill.create!(description: "Internet", category: "utilities", amount_cents: 119_90, first_due_on: due_day.(15))
  card = Bill.create!(description: "Fatura do cartão", category: "card", amount_cents: 1_800_00,
    first_due_on: due_day.(20))
  Bill.create!(description: "Financiamento do carro", category: "debt", amount_cents: 980_00,
    first_due_on: due_day.(25), ends_on: due_day.(25) >> 20)
  Bill.create!(description: "Academia", category: "health", amount_cents: 129_90, first_due_on: due_day.(8))
  Bill.create!(description: "Streaming", category: "subscriptions", amount_cents: 55_90, first_due_on: due_day.(18))
  Bill.create!(description: "IPVA", category: "transport", amount_cents: 1_450_00, recurrence: "yearly",
    first_due_on: Date.new(today.year, 1, 20) >> 12)

  # The three months before this one are settled; this month is paid up to today.
  Bill.find_each do |bill|
    (0..3).each do |back|
      month = today.beginning_of_month << back
      due_on = bill.due_on_in(month)
      next unless due_on && due_on <= today

      amount = bill == card ? 1_500_00 + (back * 137_00) : bill.amount_cents
      amount = 187_40 if bill == energy && back.zero?
      Bills::Occurrences.set!(bill: bill, month: month, amount_cents: amount, paid_on: due_on,
        account: bill == rent && back.zero? ? nubank : nil)
    end
  end
  # The card invoice of next month is already known to be higher.
  Bills::Occurrences.set!(bill: card, month: today.beginning_of_month >> 1, amount_cents: 2_350_00)

  [ [ "Carla e Pedro Almeida", 2, "Família da noiva" ], [ "Tia Helena", 1, "Família do noivo" ],
    [ "Marcos Oliveira", 2, "Amigos" ], [ "Família Tanaka", 4, "Amigos" ] ].each do |(name, size, group)|
    Guest.create!(name: name, party_size: size, group_name: group)
  end
  Guest.first.respond!(status: "confirmed", confirmed_count: 2, message: "Não perdemos por nada!")
end

puts "Demo data ready. Log in with #{DEMO_EMAIL} (password in db/seeds.rb)."
