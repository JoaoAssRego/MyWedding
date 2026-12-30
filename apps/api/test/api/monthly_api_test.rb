require "test_helper"

# The month outside the wedding, over HTTP: bills, their months, the report.
class MonthlyApiTest < ActionDispatch::IntegrationTest
  setup do
    travel_to Time.zone.local(2027, 1, 15, 12)
    @wedding, @owner = create_wedding(wedding_date: Date.new(2027, 10, 9))
    sign_in @owner
  end

  def create_bill_via_api(**attributes)
    api_post "/bills", { description: "Aluguel", category: "housing", amount_cents: 1_800_00,
      first_due_on: "2027-01-05" }.merge(attributes)
    assert_response :created
    data["id"]
  end

  test "bills: create, edit, list and delete" do
    id = create_bill_via_api
    create_bill_via_api(description: "academia", category: "health", amount_cents: 120_00)

    api_patch "/bills/#{id}", amount_cents: 1_900_00, ends_on: "2027-12-05"
    assert_equal 1_900_00, data["amount_cents"]
    assert_equal "monthly", data["recurrence"]

    api_get "/bills"
    assert_equal %w[academia Aluguel], data.map { |bill| bill["description"] }

    api_delete "/bills/#{id}"
    assert_response :no_content
  end

  test "an invalid bill is a 422 with the fields named" do
    api_post "/bills", description: " ", category: "yachts", amount_cents: 0, first_due_on: "2027-01-05",
      ends_on: "2027-01-01"

    assert_response :unprocessable_content
    assert_equal %w[amount_cents category description ends_on], error["fields"].keys.sort
    assert_equal [ "não pode ser antes do primeiro vencimento" ], error["fields"]["ends_on"]
  end

  test "the monthly report defaults to the current month" do
    create_bill_via_api
    create_bill_via_api(description: "IPVA", category: "transport", amount_cents: 900_00, recurrence: "once",
      first_due_on: "2027-02-10")
    api_patch "/members/#{@wedding.memberships.find_by!(user: @owner).id}", monthly_salary_cents: 8_000_00

    api_get "/reports/monthly"

    assert_response :ok
    assert_equal "2027-01-01", data["month"]
    assert_equal 8_000_00, data["income_cents"]
    assert_equal 1_800_00, data["totals"]["expected_cents"]
    assert_equal 6_200_00, data["totals"]["leftover_cents"]
    assert_equal 12, data["outlook"].size
    assert_equal(
      { "description" => "Aluguel", "category" => "housing", "recurrence" => "monthly", "month" => "2027-01-01",
        "due_on" => "2027-01-05", "expected_cents" => 1_800_00, "amount_cents" => 1_800_00, "paid_on" => nil,
        "status" => "overdue", "account_id" => nil, "account_name" => nil },
      data["bills"].first.except("bill_id")
    )

    api_get "/reports/monthly", month: "2027-02"
    assert_equal %w[Aluguel IPVA], data["bills"].map { |bill| bill["description"] }
    assert_equal %w[pending pending], data["bills"].map { |bill| bill["status"] }
  end

  test "the monthly report carries the payments, the open installments and the pending bank lines of the month" do
    in_wedding(@wedding) do
      account = create_account(name: "Conta corrente")
      contract = create_contract(total_cents: 1_000_00, count: 1, first_due_on: Date.new(2027, 1, 20))
      create_payment(account: account, amount_cents: 400_00, paid_on: Date.new(2027, 1, 12),
        allocations: [ [ contract.installments.first, 400_00 ] ])
      import = StatementImport.create!(account: account, filename: "extrato.csv", file_format: "csv")
      StatementLine.create!(statement_import: import, account: account, posted_on: Date.new(2027, 1, 13),
        amount_cents: -400_00, fingerprint: "1", description: "PIX")
    end

    api_get "/reports/monthly"

    payment = data["payments"].sole
    assert_equal [ "2027-01-12", 400_00, "Conta corrente", false ],
      payment.values_at("paid_on", "amount_cents", "account_name", "reconciled")
    assert_equal [ 1 ], payment["allocations"].map { |allocation| allocation["installment_number"] }
    assert_equal [ 600_00 ], data["installments"].map { |installment| installment["remaining_cents"] }
    line = data["statement_lines"].sole
    assert_equal [ "2027-01-13", "PIX", "pending" ], line.values_at("posted_on", "description", "state")
    assert_not line.key?("suggestions"), "the day asks for those, one day at a time"
    assert_equal({ "count" => 1, "first_on" => "2027-01-13" }, data["pending_lines"])
    assert_equal [], data["overdue"]
  end

  test "a month that is not a month is a 400" do
    api_get "/reports/monthly", month: "2027-13"

    assert_response :bad_request
    assert_equal "invalid_month", error["code"]
  end

  test "paying a bill from an account shows in the month and in the account" do
    id = create_bill_via_api
    in_wedding(@wedding) { @account_id = create_account(name: "Conta corrente", balance_cents: 5_000_00).id }

    api_put "/bills/#{id}/occurrences/2027-01", amount_cents: 1_750_00, paid_on: "2027-01-05",
      account_id: @account_id
    assert_response :no_content

    api_get "/reports/monthly", month: "2027-01"
    bill = data["bills"].first
    assert_equal [ "paid", 1_750_00, 1_800_00, "Conta corrente" ],
      bill.values_at("status", "amount_cents", "expected_cents", "account_name")
    assert_equal 1_750_00, data["totals"]["paid_cents"]
    assert_equal 0, data["totals"]["remaining_cents"]

    api_get "/accounts/#{@account_id}"
    assert_equal 3_250_00, data["balance_cents"]
    api_get "/account_entries", account_id: @account_id
    assert_equal [ "bill" ], data.map { |entry| entry["origin"] }

    api_delete "/account_entries/#{data.first['id']}"
    assert_response :conflict
  end

  test "undoing a payment puts the month back as the rule says" do
    id = create_bill_via_api
    api_put "/bills/#{id}/occurrences/2027-01", amount_cents: 1_750_00, paid_on: "2027-01-05"

    api_delete "/bills/#{id}/occurrences/2027-01"
    assert_response :no_content

    api_get "/reports/monthly", month: "2027-01"
    assert_equal [ "overdue", 1_800_00 ], data["bills"].first.values_at("status", "amount_cents")
  end

  test "a month the bill does not reach is a 422" do
    id = create_bill_via_api(recurrence: "once")

    api_put "/bills/#{id}/occurrences/2027-03", amount_cents: 100

    assert_response :unprocessable_content
    assert_equal "not_due", error["code"]
  end

  test "the dashboard carries the current month at a glance" do
    create_bill_via_api

    api_get "/dashboard"

    assert_equal(
      { "month" => "2027-01-01", "income_cents" => nil, "bills_cents" => 1_800_00, "wedding_cents" => 0,
        "expected_cents" => 1_800_00, "paid_cents" => 0, "remaining_cents" => 1_800_00, "leftover_cents" => nil },
      data["month"]
    )
  end

  test "the income of the month is the salary of each one in the couple plus the other income" do
    partner = create_user(name: "Bruno Lima")
    partner_membership = @wedding.memberships.create!(user: partner, role: "owner")
    @wedding.memberships.create!(user: create_user(name: "Tia Helena"), role: "member")
    api_patch "/members/#{@wedding.memberships.find_by!(user: @owner).id}", monthly_salary_cents: 5_000_00
    assert_response :ok
    api_patch "/wedding", other_income_cents: 700_00
    assert_response :ok
    assert_equal 5_700_00, data["monthly_income_cents"]

    sign_in partner
    api_patch "/members/#{partner_membership.id}", monthly_salary_cents: 4_000_00
    api_get "/reports/monthly"

    assert_equal 9_700_00, data["income_cents"]
  end

  test "only who administers the wedding sets the other income" do
    member = create_user
    @wedding.memberships.create!(user: member, role: "member")
    sign_in member

    api_patch "/wedding", other_income_cents: 1
    assert_response :forbidden
  end
end
