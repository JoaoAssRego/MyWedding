require "test_helper"

# The core finance flow over HTTP: category -> vendor -> contract ->
# installments -> payment with allocations, and what each answer looks like.
class FinanceApiTest < ActionDispatch::IntegrationTest
  setup do
    travel_to Time.zone.local(2027, 1, 15, 12)
    @wedding, @owner = create_wedding(wedding_date: Date.new(2027, 10, 9))
    sign_in @owner
  end

  def create_category_via_api(name = "Buffet")
    api_post "/categories", name: name
    assert_response :created
    data["id"]
  end

  def create_vendor_via_api(name = "Sabor & Arte")
    api_post "/vendors", name: name
    assert_response :created
    data["id"]
  end

  def create_account_via_api(opening_balance_cents: 20_000_00)
    api_post "/accounts", name: "Conta corrente", kind: "checking", opening_balance_cents: opening_balance_cents
    assert_response :created
    data["id"]
  end

  def create_contract_via_api(total_cents: 28_500_00, count: 10, first_due_on: "2027-02-10")
    api_post "/contracts", vendor_id: create_vendor_via_api, category_id: create_category_via_api,
      description: "Jantar para 120 convidados", total_cents: total_cents, signed_on: "2027-01-10",
      schedule: { installment_count: count, first_due_on: first_due_on }
    assert_response :created
    data
  end

  # --- categories and budget -------------------------------------------------

  test "categories: create, rename, list in alphabetical order and delete" do
    create_category_via_api("Flores")
    id = create_category_via_api("buffet")
    api_patch "/categories/#{id}", name: "Buffet"
    assert_equal "Buffet", data["name"]

    api_get "/categories"
    assert_equal %w[Buffet Flores], data.map { |category| category["name"] }

    api_delete "/categories/#{id}"
    assert_response :no_content
  end

  test "a duplicated category name is a 422 with the field named" do
    create_category_via_api("Buffet")
    api_post "/categories", name: " buffet "

    assert_response :unprocessable_content
    assert_equal [ "já está em uso" ], error["fields"]["name"]
  end

  test "budget lines add up in the budget report" do
    category_id = create_category_via_api
    api_post "/budget_lines", category_id: category_id, description: "Jantar", planned_cents: 30_000_00
    assert_response :created
    api_post "/budget_lines", category_id: category_id, description: "Doces", planned_cents: 4_000_00

    api_get "/reports/budget"
    assert_equal 34_000_00, data["categories"].first["planned_cents"]
    assert_equal 34_000_00, data["totals"]["variance_cents"]
  end

  test "an amount with decimals is refused: cents are integers" do
    category_id = create_category_via_api
    api_post "/budget_lines", category_id: category_id, description: "Jantar", planned_cents: 1750000.4

    assert_response :unprocessable_content
    assert_equal [ "não é um número inteiro" ], error["fields"]["planned_cents"]
  end

  # --- vendors and their quotes ------------------------------------------------

  test "a vendor's quote is recorded, changed and cleared" do
    api_post "/vendors", name: "DJ Lume", quoted_cents: 3_800_00
    assert_response :created
    assert_equal 3_800_00, data["quoted_cents"]
    id = data["id"]

    api_patch "/vendors/#{id}", quoted_cents: 3_500_00
    assert_equal 3_500_00, data["quoted_cents"]

    # A change to something else leaves the quote alone.
    api_patch "/vendors/#{id}", phone: "(19) 98888-0000"
    assert_equal 3_500_00, data["quoted_cents"]

    api_patch "/vendors/#{id}", quoted_cents: nil
    assert_response :success
    api_get "/vendors"
    assert_nil data.first.fetch("quoted_cents")
  end

  test "a quote of zero, negative or with decimals is refused" do
    [ 0, -100, 1750000.4 ].each do |cents|
      api_post "/vendors", name: "DJ Lume", quoted_cents: cents
      assert_response :unprocessable_content
      assert_equal %w[quoted_cents], error["fields"].keys
    end
  end

  test "a quote is not a commitment: the budget report ignores it" do
    category_id = create_category_via_api("Música")
    api_post "/budget_lines", category_id: category_id, description: "Banda", planned_cents: 5_000_00
    api_post "/vendors", name: "DJ Lume", category_id: category_id, quoted_cents: 3_800_00

    api_get "/reports/budget"
    assert_equal 0, data["totals"]["committed_cents"]
    assert_equal 5_000_00, data["totals"]["variance_cents"]
  end

  # --- contracts and installments ---------------------------------------------

  test "a contract is created with installments that add up to the total, cent by cent" do
    contract = create_contract_via_api(total_cents: 28_500_01, count: 10)
    amounts = contract["installments"].map { |installment| installment["amount_cents"] }

    assert_equal 28_500_01, amounts.sum
    assert_equal [ 2_850_01 ] + ([ 2_850_00 ] * 9), amounts
    assert_equal "2027-02-10", contract["installments"].first["due_on"]
    assert_equal "2027-11-10", contract["installments"].last["due_on"]
    assert_equal %w[pending], contract["installments"].map { |installment| installment["status"] }.uniq
    assert_equal 0, contract["paid_cents"]
    assert_equal "2027-02-10", contract["next_due_on"]
  end

  test "a contract with explicit installments that do not add up is refused and leaves nothing behind" do
    vendor_id = create_vendor_via_api
    category_id = create_category_via_api
    api_post "/contracts", vendor_id: vendor_id, category_id: category_id, description: "Foto",
      total_cents: 6_900_00, schedule: { installments: [ { amount_cents: 2_000_00, due_on: "2027-02-01" } ] }

    assert_response :unprocessable_content
    assert_equal "installments_sum_mismatch", error["code"]
    api_get "/contracts"
    assert_empty data
  end

  test "a contract without vendor or description lists what is missing" do
    api_post "/contracts", total_cents: 100, schedule: { installment_count: 1, first_due_on: "2027-02-01" }

    assert_response :unprocessable_content
    assert_equal %w[category description vendor], error["fields"].keys.sort
  end

  test "installments can be filtered by derived status" do
    contract = create_contract_via_api(total_cents: 4_000_00, count: 4, first_due_on: "2026-12-10")
    first, second, third, = contract["installments"]
    account_id = create_account_via_api
    api_post "/payments", account_id: account_id, paid_on: "2027-01-10", amount_cents: 1_300_00,
      allocations: [ { installment_id: first["id"], amount_cents: 1_000_00 },
                     { installment_id: third["id"], amount_cents: 300_00 } ]
    assert_response :created

    statuses = lambda do |filter|
      api_get "/installments", status: filter
      data.map { |installment| installment["number"] }
    end

    assert_equal [ 1 ], statuses.call("paid")
    assert_equal [ 2 ], statuses.call("overdue")
    assert_equal [ 3 ], statuses.call("partial")
    assert_equal [ 4 ], statuses.call("pending")
    assert_equal [ 2, 3, 4 ], statuses.call("open")
    assert_equal second["id"], (api_get("/alerts") && data.first["id"])
  end

  test "an unknown status filter is a 400" do
    api_get "/installments", status: "atrasada"

    assert_response :bad_request
  end

  test "the due date of an installment can move; its amount cannot" do
    installment = create_contract_via_api["installments"].first
    api_patch "/installments/#{installment['id']}", due_on: "2027-03-01", amount_cents: 1

    assert_response :ok
    assert_equal "2027-03-01", data["due_on"]
    assert_equal installment["amount_cents"], data["amount_cents"]
  end

  test "rescheduling replaces the installments, with a new total when given" do
    contract = create_contract_via_api(total_cents: 3_000_00, count: 3)
    api_put "/contracts/#{contract['id']}/installments", total_cents: 3_200_00,
      schedule: { installment_count: 2, first_due_on: "2027-05-05" }

    assert_response :ok
    assert_equal 3_200_00, data["total_cents"]
    assert_equal [ 1_600_00, 1_600_00 ], data["installments"].map { |installment| installment["amount_cents"] }
  end

  test "a contract with payments cannot be rescheduled or deleted" do
    contract = create_contract_via_api(total_cents: 3_000_00, count: 3)
    api_post "/payments", account_id: create_account_via_api, paid_on: "2027-01-10", amount_cents: 100,
      allocations: [ { installment_id: contract["installments"].first["id"], amount_cents: 100 } ]

    api_put "/contracts/#{contract['id']}/installments", schedule: { installment_count: 2, first_due_on: "2027-05-05" }
    assert_response :conflict
    assert_equal "contract_has_payments", error["code"]

    api_delete "/contracts/#{contract['id']}"
    assert_response :conflict
  end

  test "a vendor with contracts cannot be deleted" do
    contract = create_contract_via_api
    api_delete "/vendors/#{contract['vendor_id']}"

    assert_response :conflict
    assert_equal "in_use", error["code"]
  end

  # --- payments ----------------------------------------------------------------

  test "one payment settles three installments and the contract reflects it" do
    contract = create_contract_via_api(total_cents: 9_000_00, count: 3)
    api_post "/payments", account_id: create_account_via_api, paid_on: "2027-01-12", amount_cents: 9_000_00,
      payment_method: "pix", description: "Três parcelas de uma vez",
      allocations: contract["installments"].map { |installment| { installment_id: installment["id"], amount_cents: 3_000_00 } }

    assert_response :created
    assert_equal 3, data["allocations"].size
    assert_equal 0, data["unallocated_cents"]
    assert_equal "Sabor & Arte", data["allocations"].first["vendor_name"]

    api_get "/contracts/#{contract['id']}"
    assert_equal 9_000_00, data["paid_cents"]
    assert_equal %w[paid paid paid], data["installments"].map { |installment| installment["status"] }
    assert_nil data["next_due_on"]
  end

  test "a payment that allocates more than an installment owes is a 422 and saves nothing" do
    contract = create_contract_via_api(total_cents: 1_000_00, count: 1)
    account_id = create_account_via_api
    api_post "/payments", account_id: account_id, paid_on: "2027-01-12", amount_cents: 2_000_00,
      allocations: [ { installment_id: contract["installments"].first["id"], amount_cents: 1_000_01 } ]

    assert_response :unprocessable_content
    assert_equal "allocation_exceeds_installment", error["code"]
    api_get "/payments"
    assert_empty data
  end

  test "payments are paginated, newest first" do
    account_id = create_account_via_api
    3.times { |index| api_post "/payments", account_id: account_id, paid_on: "2027-01-0#{index + 1}", amount_cents: 100 }

    api_get "/payments", per: 2
    assert_equal %w[2027-01-03 2027-01-02], data.map { |payment| payment["paid_on"] }
    assert_equal({ "page" => 1, "per" => 2, "total" => 3 }, response.parsed_body["meta"])

    api_get "/payments", per: 2, page: 2
    assert_equal %w[2027-01-01], data.map { |payment| payment["paid_on"] }
  end

  test "updating a payment without the allocations key keeps its allocations" do
    contract = create_contract_via_api(total_cents: 1_000_00, count: 1)
    api_post "/payments", account_id: create_account_via_api, paid_on: "2027-01-12", amount_cents: 1_000_00,
      allocations: [ { installment_id: contract["installments"].first["id"], amount_cents: 1_000_00 } ]
    api_patch "/payments/#{data['id']}", description: "Nova descrição"

    assert_response :ok
    assert_equal "Nova descrição", data["description"]
    assert_equal 1, data["allocations"].size
  end

  # --- accounts ----------------------------------------------------------------

  test "an account balance follows snapshots, entries and payments" do
    account_id = create_account_via_api(opening_balance_cents: 10_000_00)
    api_post "/account_entries", account_id: account_id, kind: "deposit", amount_cents: 2_500_00,
      occurred_on: "2027-01-15", description: "Aporte"
    assert_response :created
    api_post "/payments", account_id: account_id, paid_on: "2027-01-15", amount_cents: 400_00

    # The opening snapshot is today's: only what happens after today moves it.
    api_get "/accounts/#{account_id}"
    assert_equal 10_000_00, data["balance_cents"]

    travel_to Time.zone.local(2027, 1, 20, 12)
    api_post "/account_entries", account_id: account_id, kind: "withdrawal", amount_cents: 1_000_00,
      occurred_on: "2027-01-18"
    api_get "/accounts/#{account_id}"
    assert_equal 9_000_00, data["balance_cents"]
    assert_equal "2027-01-15", data["snapshot_on"]
  end

  test "an account with payments is archived, not deleted" do
    account_id = create_account_via_api
    api_post "/payments", account_id: account_id, paid_on: "2027-01-12", amount_cents: 100

    api_delete "/accounts/#{account_id}"
    assert_response :conflict

    api_patch "/accounts/#{account_id}", archived: true
    assert_response :ok
    assert data["archived"]
  end

  test "a balance snapshot in the future is refused" do
    api_post "/balance_snapshots", account_id: create_account_via_api, observed_on: "2027-02-01", balance_cents: 1

    assert_response :unprocessable_content
    assert_equal [ "não pode ser no futuro" ], error["fields"]["observed_on"]
  end

  # --- reports -----------------------------------------------------------------

  test "the dashboard answers the question: does the money cover the bills?" do
    contract = create_contract_via_api(total_cents: 30_000_00, count: 3, first_due_on: "2027-02-10")
    api_post "/accounts", name: "Reserva", kind: "savings", opening_balance_cents: 5_000_00
    assert_response :created
    api_post "/investments", account_id: data["id"], name: "Caixinha", monthly_contribution_cents: 2_000_00
    assert_response :created

    api_get "/dashboard"
    assert_response :ok
    cash_flow = data["cash_flow"]

    assert_equal 267, data["days_until_wedding"]
    assert_equal 5_000_00, cash_flow["opening_balance_cents"]
    assert_equal 30_000_00, cash_flow["total_due_cents"]
    assert_equal false, cash_flow["covered"]
    assert_equal "2027-02-01", cash_flow["first_shortfall_month"]
    assert_equal 10, cash_flow["months"].size
    assert_equal "none", cash_flow["cdi"]["source"]
    assert_equal contract["total_cents"], data["budget"]["totals"]["contracted_cents"]
    assert_equal 0, data["overdue_count"]
  end

  test "the cash flow report is covered when contributions arrive before the bills" do
    create_contract_via_api(total_cents: 6_000_00, count: 3, first_due_on: "2027-03-10")
    api_post "/accounts", name: "Reserva", opening_balance_cents: 1_000_00
    api_post "/investments", account_id: data["id"], name: "Caixinha", monthly_contribution_cents: 2_000_00

    api_get "/reports/cash_flow"

    assert data["covered"]
    assert_nil data["first_shortfall_month"]
    assert_equal 1_000_00 + (9 * 2_000_00) - 6_000_00, data["final_balance_cents"]
  end

  test "the CDI endpoint reports the manual rate when there is no series" do
    api_patch "/wedding", manual_cdi_annual_bps: 1_400
    assert_response :ok

    api_get "/cdi"
    assert_equal "manual", data["source"]
    assert_in_delta 14.0, data["annual_rate_percent"], 0.01
  end

  # --- audit ---------------------------------------------------------------------

  test "the audit log records who did what" do
    id = create_category_via_api("Buffet")
    api_patch "/categories/#{id}", name: "Buffet e doces"

    api_get "/audit_events", auditable_type: "Category"
    assert_equal %w[update create], data.map { |event| event["action"] }
    assert_equal [ "Buffet", "Buffet e doces" ], data.first["changeset"]["name"]
    assert_equal @owner.name, data.first["user_name"]
  end
end
