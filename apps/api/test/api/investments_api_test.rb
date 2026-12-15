require "test_helper"

# An account and what is invested through it, over HTTP.
class InvestmentsApiTest < ActionDispatch::IntegrationTest
  setup do
    travel_to Time.zone.local(2027, 1, 15, 12)
    @wedding, @owner = create_wedding(wedding_date: Date.new(2027, 10, 9))
    sign_in @owner
    # The balance was read a month ago, so what moves from then on counts.
    in_wedding(@wedding) { @account_id = create_account(name: "Nubank", balance_cents: 3_000_00).id }
  end

  def create_investment_via_api(**attributes)
    api_post "/investments", { account_id: @account_id, name: "Caixinha do casamento", kind: "cdb",
      yield_kind: "cdi_percent", yield_rate_bps: 11_000, monthly_contribution_cents: 1_500_00 }.merge(attributes)
    assert_response :created
    data["id"]
  end

  test "an account has a cash balance, and its investments are counted apart" do
    create_investment_via_api(opening_balance_cents: 20_000_00)

    api_get "/accounts/#{@account_id}"

    assert_equal 3_000_00, data["balance_cents"]
    assert_equal 20_000_00, data["invested_cents"]
    assert_not_includes data.keys, "yield_kind"
    assert_not_includes data.keys, "monthly_contribution_cents"
  end

  test "an investment carries the yield and the monthly contribution" do
    id = create_investment_via_api(opening_balance_cents: 20_000_00)

    api_get "/investments/#{id}"

    assert_equal(
      { "account_id" => @account_id, "account_name" => "Nubank", "name" => "Caixinha do casamento", "kind" => "cdb",
        "yield_kind" => "cdi_percent", "yield_rate_bps" => 11_000, "monthly_contribution_cents" => 1_500_00,
        "archived" => false, "balance_cents" => 20_000_00, "earned_cents" => 0, "valued_on" => nil },
      data.except("id")
    )
  end

  test "the opening value was never in the account: its cash does not change" do
    id = create_investment_via_api(opening_balance_cents: 20_000_00)

    api_get "/investment_entries", investment_id: id
    assert_equal [ [ "deposit", 20_000_00, false, "Valor inicial" ] ],
      data.map { |entry| entry.values_at("kind", "amount_cents", "through_account", "description") }
    api_get "/account_entries", account_id: @account_id
    assert_empty data
  end

  test "a deposit moves money from the account's cash into the investment" do
    id = create_investment_via_api

    api_post "/investment_entries", investment_id: id, kind: "deposit", amount_cents: 1_000_00,
      occurred_on: "2027-01-10"
    assert_response :created
    assert data["through_account"]

    api_get "/investments/#{id}"
    assert_equal 1_000_00, data["balance_cents"]
    api_get "/accounts/#{@account_id}"
    assert_equal 2_000_00, data["balance_cents"]
    assert_equal 1_000_00, data["invested_cents"]
  end

  test "the account entry of a movement cannot be edited or deleted on its own" do
    id = create_investment_via_api
    api_post "/investment_entries", investment_id: id, kind: "deposit", amount_cents: 1_000_00,
      occurred_on: "2027-01-10"
    api_get "/account_entries", account_id: @account_id
    entry = data.first
    assert_equal "investment", entry["origin"]

    api_delete "/account_entries/#{entry['id']}"
    assert_response :conflict
    assert_equal "managed_entry", error["code"]
    api_patch "/account_entries/#{entry['id']}", amount_cents: 1
    assert_response :conflict

    api_get "/accounts/#{@account_id}"
    assert_equal 2_000_00, data["balance_cents"]
  end

  test "deleting a movement undoes both sides" do
    id = create_investment_via_api
    api_post "/investment_entries", investment_id: id, kind: "deposit", amount_cents: 1_000_00,
      occurred_on: "2027-01-10"

    api_delete "/investment_entries/#{data['id']}"
    assert_response :no_content

    api_get "/accounts/#{@account_id}"
    assert_equal 3_000_00, data["balance_cents"]
    assert_equal 0, data["invested_cents"]
  end

  test "withdrawing more than the investment holds is a 422 that names the field" do
    id = create_investment_via_api(opening_balance_cents: 500_00)

    api_post "/investment_entries", investment_id: id, kind: "withdrawal", amount_cents: 600_00,
      occurred_on: "2027-01-15"

    assert_response :unprocessable_content
    assert_equal "insufficient_balance", error["code"]
    assert_equal [ "maior que o saldo do investimento" ], error["fields"]["amount_cents"]
  end

  test "informing the current value records what the investment earned" do
    id = create_investment_via_api(opening_balance_cents: 20_000_00)

    api_post "/investments/#{id}/value", value_cents: 20_410_00
    assert_response :ok

    assert_equal 20_410_00, data["balance_cents"]
    assert_equal 410_00, data["earned_cents"]
    assert_equal "2027-01-15", data["valued_on"]
  end

  test "an invalid rate is a 422" do
    api_post "/investments", account_id: @account_id, name: "CDB", yield_kind: "cdi_percent", yield_rate_bps: 200_000

    assert_response :unprocessable_content
    assert error["fields"].key?("yield_rate_bps")
  end

  test "an archived investment leaves the account's invested total and the projection" do
    id = create_investment_via_api(opening_balance_cents: 20_000_00)

    api_patch "/investments/#{id}", archived: true
    assert data["archived"]

    api_get "/accounts/#{@account_id}"
    assert_equal 0, data["invested_cents"]
    api_get "/reports/cash_flow"
    assert_equal 3_000_00, data["opening_balance_cents"]
  end

  test "an account with investments is archived, not deleted" do
    create_investment_via_api

    api_delete "/accounts/#{@account_id}"

    assert_response :conflict
  end

  test "an investment that moved the account's cash is not deleted until that is undone" do
    id = create_investment_via_api
    api_post "/investment_entries", investment_id: id, kind: "deposit", amount_cents: 1_000_00,
      occurred_on: "2027-01-10"

    api_delete "/investments/#{id}"
    assert_response :conflict
    assert_match "passaram pela conta", error["message"]

    api_delete "/investment_entries/#{data_of_entries(id).first['id']}"
    api_delete "/investments/#{id}"
    assert_response :no_content
  end

  test "an investment whose ledger never touched the account is deleted with its entries" do
    id = create_investment_via_api(opening_balance_cents: 20_000_00)
    api_post "/investments/#{id}/value", value_cents: 20_100_00

    api_delete "/investments/#{id}"

    assert_response :no_content
    assert_empty data_of_entries(id)
    api_get "/accounts/#{@account_id}"
    assert_equal 0, data["invested_cents"]
  end

  def data_of_entries(investment_id)
    api_get "/investment_entries", investment_id: investment_id
    data
  end

  test "the projection yields on the investment and never on the account's cash" do
    api_patch "/wedding", manual_cdi_annual_bps: 1_400
    create_investment_via_api(opening_balance_cents: 20_000_00, monthly_contribution_cents: 1_000_00)

    api_get "/reports/cash_flow"

    assert_equal 23_000_00, data["opening_balance_cents"]
    # January is the current month: no contribution; nine full months follow.
    assert_equal 9 * 1_000_00, data["total_contributions_cents"]
    with_cash_only = YieldRate.yield_cents(balance_cents: 3_000_00, daily_rate: 0.0005, business_days: 1)
    assert_operator data["total_yield_cents"], :>, with_cash_only

    api_patch "/investments/#{data_of_investments.first['id']}", yield_kind: "none", yield_rate_bps: 0
    api_get "/reports/cash_flow"
    assert_equal 0, data["total_yield_cents"]
  end

  def data_of_investments
    api_get "/investments"
    data
  end
end
