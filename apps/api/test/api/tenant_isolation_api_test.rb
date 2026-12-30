require "test_helper"

# Tenant isolation seen from outside: two couples, and everything Carla tries
# against Ana's data over HTTP.
class TenantIsolationApiTest < ActionDispatch::IntegrationTest
  setup do
    @ana_wedding, @ana = create_wedding(name: "Ana & Bruno")
    @carla_wedding, @carla = create_wedding(name: "Carla & Davi")
    in_wedding(@ana_wedding) do
      @category = create_category(name: "Buffet da Ana")
      @vendor = create_vendor(name: "Fornecedor da Ana")
      @account = create_account(name: "Conta da Ana")
      @contract = create_contract(description: "Contrato da Ana")
      @installment = @contract.installments.first
      @payment = create_payment(account: @account, amount_cents: 100_00)
      @guest = Guest.create!(name: "Convidada da Ana")
      @investment = create_investment(account: @account, name: "Caixinha da Ana", balance_cents: 500_00)
      @bill = create_bill(description: "Aluguel da Ana")
    end
    sign_in @carla
  end

  test "lists never include another wedding's rows" do
    %w[/categories /vendors /contracts /installments /payments /accounts /guests /audit_events
       /account_entries /balance_snapshots /statement_imports /statement_lines /attachments
       /investments /investment_entries /bills].each do |path|
      api_get path

      assert_response :ok, "GET #{path}"
      assert_empty data, "GET #{path} leaked rows of another wedding"
    end
  end

  test "reading another wedding's record by id is a 404" do
    {
      "/categories/#{@category.id}" => nil, "/vendors/#{@vendor.id}" => nil, "/contracts/#{@contract.id}" => nil,
      "/installments/#{@installment.id}" => nil, "/payments/#{@payment.id}" => nil,
      "/accounts/#{@account.id}" => nil, "/guests/#{@guest.id}" => nil,
      "/investments/#{@investment.id}" => nil, "/bills/#{@bill.id}" => nil
    }.each_key do |path|
      api_get path

      assert_response :not_found, "GET #{path} must not find another wedding's record"
    end
  end

  test "changing or deleting another wedding's record is a 404 and changes nothing" do
    api_patch "/categories/#{@category.id}", name: "Invadida"
    assert_response :not_found
    api_delete "/payments/#{@payment.id}"
    assert_response :not_found
    api_delete "/contracts/#{@contract.id}"
    assert_response :not_found

    in_wedding(@ana_wedding) do
      assert_equal "Buffet da Ana", @category.reload.name
      assert Payment.exists?(@payment.id)
      assert Contract.exists?(@contract.id)
    end
  end

  test "a new record cannot reference another wedding's records" do
    api_post "/vendors", name: "Meu fornecedor", category_id: @category.id
    assert_response :unprocessable_content

    # The account is looked up through the tenant scope: for this wedding,
    # Ana's account does not exist.
    api_post "/payments", account_id: @account.id, paid_on: "2027-01-10", amount_cents: 100
    assert_response :not_found
    api_post "/account_entries", account_id: @account.id, kind: "deposit", amount_cents: 100, occurred_on: "2027-01-10"
    assert_response :not_found
    api_post "/balance_snapshots", account_id: @account.id, observed_on: "2027-01-10", balance_cents: 100
    assert_response :not_found
    api_post "/investments", account_id: @account.id, name: "Meu investimento"
    assert_response :not_found
    api_post "/investment_entries", investment_id: @investment.id, kind: "withdrawal", amount_cents: 100,
      occurred_on: "2027-01-10"
    assert_response :not_found
    api_put "/bills/#{@bill.id}/occurrences/#{Date.current.strftime('%Y-%m')}", amount_cents: 1
    assert_response :not_found

    api_post "/categories", name: "Minha"
    my_category = data["id"]
    api_post "/vendors", name: "Meu fornecedor"
    api_post "/contracts", vendor_id: data["id"], category_id: my_category, description: "Meu contrato",
      total_cents: 1_000, schedule: { installment_count: 1, first_due_on: "2027-01-10" }
    assert_response :created
    api_post "/accounts", name: "Minha conta"
    api_post "/payments", account_id: data["id"], paid_on: "2027-01-10", amount_cents: 100,
      allocations: [ { installment_id: @installment.id, amount_cents: 100 } ]
    assert_response :not_found
    assert_equal "installment_not_found", error["code"]
  end

  test "a wedding_id sent by the client is ignored: the tenant comes from the session" do
    api_post "/categories", name: "Minha categoria", wedding_id: @ana_wedding.id
    assert_response :created

    in_wedding(@ana_wedding) { assert_equal [ "Buffet da Ana" ], Category.pluck(:name) }
    in_wedding(@carla_wedding) { assert_equal [ "Minha categoria" ], Category.pluck(:name) }
  end

  test "switching to a wedding the user does not belong to is refused" do
    api_put "/session/wedding", wedding_id: @ana_wedding.id
    assert_response :not_found

    api_get "/categories"
    assert_empty data
  end

  test "a member removed from a wedding loses access on the next request" do
    api_get "/categories"
    assert_response :ok

    @carla_wedding.memberships.find_by!(user: @carla).destroy!
    api_get "/categories"

    assert_response :conflict
    assert_equal "no_wedding", error["code"]
  end

  test "reports only count the session's wedding" do
    api_get "/reports/budget"
    assert_empty data["categories"]

    api_get "/dashboard"
    assert_response :ok
    assert_equal 0, data["budget"]["totals"]["contracted_cents"]
    assert_equal 0, data["guests"]["invitations"]
    assert_equal 0, data["cash_flow"]["opening_balance_cents"]

    api_get "/reports/monthly"
    assert_response :ok
    assert_empty data["bills"]
    assert_empty data["installments"]
    assert_empty data["payments"]
    assert_empty data["statement_lines"]
    assert_empty data["overdue"]
    assert_equal 0, data["pending_lines"]["count"]
    assert_equal 0, data["totals"]["expected_cents"]
  end
end
