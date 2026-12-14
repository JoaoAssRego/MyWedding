require "test_helper"

class StatementReconcileTest < ActiveSupport::TestCase
  setup do
    @wedding, @owner = create_wedding
  end

  # A statement with one line of the given amount, posted on 10/11/2026.
  def line_for(account, amount_cents, posted_on: Date.new(2026, 11, 10))
    statement_import = StatementImport.create!(account: account, filename: "x.ofx", file_format: "ofx")
    statement_import.statement_lines.create!(
      account: account, posted_on: posted_on, amount_cents: amount_cents, fingerprint: SecureRandom.hex
    )
  end

  test "a debit suggests the payment of the same amount within three days" do
    in_wedding(@wedding) do
      account = create_account
      match = create_payment(account: account, amount_cents: 1_000_00, paid_on: Date.new(2026, 11, 8))
      create_payment(account: account, amount_cents: 1_000_00, paid_on: Date.new(2026, 11, 2))
      create_payment(account: account, amount_cents: 999_00, paid_on: Date.new(2026, 11, 10))
      line = line_for(account, -1_000_00)

      assert_equal [ match ], Statements::Reconcile.suggestions_for(line)[:payments]
    end
  end

  test "a credit suggests the deposit of the same amount" do
    in_wedding(@wedding) do
      account = create_account
      deposit = account.account_entries.create!(kind: "deposit", amount_cents: 3_500_00, occurred_on: Date.new(2026, 11, 11))
      line = line_for(account, 3_500_00)

      assert_equal [ deposit ], Statements::Reconcile.suggestions_for(line)[:account_entries]
      assert_empty Statements::Reconcile.suggestions_for(line)[:payments]
    end
  end

  test "matching links the line to the payment, and the payment stops being suggested" do
    in_wedding(@wedding) do
      account = create_account
      payment = create_payment(account: account, amount_cents: 1_000_00, paid_on: Date.new(2026, 11, 10))
      line = line_for(account, -1_000_00)
      other_line = line_for(account, -1_000_00)

      Statements::Reconcile.match!(line, payment: payment)

      assert_equal "matched", line.state
      assert_empty Statements::Reconcile.suggestions_for(other_line)[:payments]
    end
  end

  test "a payment of a different amount cannot be matched" do
    in_wedding(@wedding) do
      account = create_account
      payment = create_payment(account: account, amount_cents: 900_00, paid_on: Date.new(2026, 11, 10))

      error = assert_raises(ApplicationError) { Statements::Reconcile.match!(line_for(account, -1_000_00), payment: payment) }
      assert_equal "invalid_match", error.code
    end
  end

  test "a payment from another account cannot be matched" do
    in_wedding(@wedding) do
      payment = create_payment(account: create_account(name: "Outra"), amount_cents: 1_000_00)

      error = assert_raises(ApplicationError) do
        Statements::Reconcile.match!(line_for(create_account, -1_000_00), payment: payment)
      end
      assert_equal "invalid_match", error.code
    end
  end

  test "a payment already matched to another line is refused" do
    in_wedding(@wedding) do
      account = create_account
      payment = create_payment(account: account, amount_cents: 1_000_00)
      Statements::Reconcile.match!(line_for(account, -1_000_00), payment: payment)

      error = assert_raises(ApplicationError) { Statements::Reconcile.match!(line_for(account, -1_000_00), payment: payment) }
      assert_equal "already_matched", error.code
    end
  end

  test "auto match links the lines with exactly one candidate and leaves the ambiguous ones" do
    in_wedding(@wedding) do
      account = create_account
      create_payment(account: account, amount_cents: 1_000_00, paid_on: Date.new(2026, 11, 10))
      create_payment(account: account, amount_cents: 200_00, paid_on: Date.new(2026, 11, 9))
      create_payment(account: account, amount_cents: 200_00, paid_on: Date.new(2026, 11, 11))
      clear = line_for(account, -1_000_00)
      ambiguous = line_for(account, -200_00)
      unknown = line_for(account, -77_00)

      assert_equal 1, Statements::Reconcile.auto_match!([ clear, ambiguous, unknown ])
      assert_equal %w[matched pending pending], [ clear, ambiguous, unknown ].map { |line| line.reload.state }
    end
  end

  test "ignoring and restoring a line" do
    in_wedding(@wedding) do
      line = line_for(create_account, -15_00)
      Statements::Reconcile.ignore!(line)
      assert_equal "ignored", line.state

      Statements::Reconcile.unmatch!(line)
      assert_equal "pending", line.state
    end
  end

  test "a line nobody recorded becomes an account entry, already reconciled" do
    in_wedding(@wedding) do
      account = create_account
      line = line_for(account, 250_00)
      entry = Statements::Reconcile.create_entry_from!(line, description: "Presente da tia")

      assert_equal [ "deposit", 250_00, Date.new(2026, 11, 10) ], [ entry.kind, entry.amount_cents, entry.occurred_on ]
      assert_equal entry, line.reload.account_entry
    end
  end

  test "deleting a matched payment leaves the line pending again" do
    in_wedding(@wedding) do
      account = create_account
      payment = create_payment(account: account, amount_cents: 1_000_00)
      line = line_for(account, -1_000_00)
      Statements::Reconcile.match!(line, payment: payment)
      payment.destroy!

      assert_equal "pending", line.reload.state
    end
  end
end
