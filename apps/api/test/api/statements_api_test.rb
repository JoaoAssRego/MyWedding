require "test_helper"

class StatementsApiTest < ActionDispatch::IntegrationTest
  OFX = <<~OFX
    <OFX><BANKTRANLIST>
    <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105<TRNAMT>-1000.00<FITID>A1<MEMO>PIX CASARAO</STMTTRN>
    <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261107<TRNAMT>-89.90<FITID>A2<MEMO>FLORICULTURA</STMTTRN>
    <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>3500.00<FITID>A3<MEMO>APORTE</STMTTRN>
    </BANKTRANLIST></OFX>
  OFX

  setup do
    @wedding, @owner = create_wedding
    in_wedding(@wedding) do
      @account = create_account
      @contract = create_contract(total_cents: 1_000_00, count: 1, first_due_on: Date.new(2026, 11, 5))
      @installment = @contract.installments.first
      @payment = create_payment(account: @account, amount_cents: 1_000_00, paid_on: Date.new(2026, 11, 4),
        allocations: [ [ @installment, 1_000_00 ] ])
    end
    sign_in @owner
  end

  def upload(content = OFX, filename: "extrato.ofx")
    file = Tempfile.new([ "extrato", File.extname(filename) ])
    file.binmode
    file.write(content)
    file.rewind
    post "/api/v1/statement_imports", params: {
      account_id: @account.id, file: Rack::Test::UploadedFile.new(file.path, "application/octet-stream", true,
        original_filename: filename)
    }
  ensure
    file&.close!
  end

  test "uploading a statement imports its lines, with suggestions for the pending ones" do
    upload
    assert_response :created
    assert_equal [ 3, 0, 3 ], data.values_at("lines_count", "duplicates_count", "pending_count")

    api_get "/statement_lines", statement_import_id: data["id"]
    first, second, third = data

    assert_equal [ -1_000_00, -89_90, 3_500_00 ], data.map { |line| line["amount_cents"] }
    assert_equal [ @payment.id ], first["suggestions"]["payments"].map { |payment| payment["id"] }
    assert_empty second["suggestions"]["payments"]
    assert_empty third["suggestions"]["account_entries"]
  end

  test "the lines of one day, with their suggestions" do
    upload

    api_get "/statement_lines", posted_on: "2026-11-05"
    assert_equal [ "PIX CASARAO" ], data.map { |line| line["description"] }
    assert_equal [ @payment.id ], data.first["suggestions"]["payments"].map { |payment| payment["id"] }

    api_get "/statement_lines", posted_on: "05/11/2026"
    assert_response :bad_request
  end

  test "uploading the same file again is a 409" do
    upload
    upload

    assert_response :conflict
    assert_equal "statement_already_imported", error["code"]
  end

  test "a file that is not a statement is a 422 with the reason" do
    upload("isto não é um extrato", filename: "nota.csv")

    assert_response :unprocessable_content
    assert_equal "invalid_statement", error["code"]
  end

  test "a request without a file is a 400" do
    post "/api/v1/statement_imports", params: { account_id: @account.id }

    assert_response :bad_request
  end

  test "auto match reconciles the unambiguous line and reports how many" do
    upload
    import_id = data["id"]
    api_post "/statement_imports/#{import_id}/auto_match"

    assert_response :ok
    assert_equal 1, data["matched_count"]
    assert_equal 2, data["pending_count"]

    api_get "/payments/#{@payment.id}"
    assert data["reconciled"]
    api_get "/statement_lines", statement_import_id: import_id, state: "matched"
    assert_equal [ @payment.id ], data.map { |line| line["payment_id"] }
  end

  test "a line is matched by hand, unmatched, ignored and restored" do
    upload
    api_get "/statement_lines", state: "pending"
    line_id = data.first["id"]

    api_post "/statement_lines/#{line_id}/match", payment_id: @payment.id
    assert_response :ok
    assert_equal "matched", data["state"]

    api_post "/statement_lines/#{line_id}/ignore"
    assert_response :conflict

    api_post "/statement_lines/#{line_id}/unmatch"
    assert_equal "pending", data["state"]
    api_post "/statement_lines/#{line_id}/ignore"
    assert_equal "ignored", data["state"]
    api_post "/statement_lines/#{line_id}/unmatch"
    assert_equal "pending", data["state"]
  end

  test "a debit nobody recorded becomes a payment, reconciled in the same step" do
    upload
    api_get "/statement_lines", state: "pending"
    flowers = data.find { |line| line["amount_cents"] == -89_90 }
    api_post "/categories", name: "Flores"
    category_id = data["id"]

    api_post "/statement_lines/#{flowers['id']}/create_payment", category_id: category_id, payment_method: "card"
    assert_response :created
    assert_equal "matched", data["state"]

    api_get "/payments/#{data['payment_id']}"
    assert_equal [ 89_90, "2026-11-07", "FLORICULTURA", "Flores", true ],
      data.values_at("amount_cents", "paid_on", "description", "category_name", "reconciled")
  end

  test "a credit nobody recorded becomes a deposit" do
    upload
    api_get "/statement_lines", state: "pending"
    credit = data.find { |line| line["amount_cents"].positive? }

    api_post "/statement_lines/#{credit['id']}/create_entry", description: "Aporte de novembro"
    assert_response :created

    api_get "/account_entries", account_id: @account.id
    assert_equal [ [ "deposit", 3_500_00, "Aporte de novembro", true ] ],
      data.map { |entry| entry.values_at("kind", "amount_cents", "description", "reconciled") }
  end

  test "a credit cannot become a payment" do
    upload
    api_get "/statement_lines", state: "pending"
    credit = data.find { |line| line["amount_cents"].positive? }

    api_post "/statement_lines/#{credit['id']}/create_payment"
    assert_response :unprocessable_content
  end

  test "deleting an import removes its lines and leaves the payment unreconciled" do
    upload
    import_id = data["id"]
    api_post "/statement_imports/#{import_id}/auto_match"

    api_delete "/statement_imports/#{import_id}"
    assert_response :no_content

    api_get "/payments/#{@payment.id}"
    assert_response :ok
    assert_equal false, data["reconciled"]
  end
end
