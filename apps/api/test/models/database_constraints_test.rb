require "test_helper"

# What the database refuses on its own, with the validations out of the way
# (save(validate: false)). Each test names the constraint it expects, so a
# test cannot pass because some other rule fired first.
class DatabaseConstraintsTest < ActiveSupport::TestCase
  setup do
    @wedding, = create_wedding
  end

  def assert_violates(constraint, exception = ActiveRecord::StatementInvalid, &block)
    error = assert_raises(exception) { ApplicationRecord.transaction(requires_new: true, &block) }
    assert_match constraint, error.message
  end

  test "a contract total must be greater than zero" do
    in_wedding(@wedding) do
      contract = create_contract
      assert_violates("contracts_total_cents_check") { contract.update_column(:total_cents, 0) }
    end
  end

  test "a vendor's quote is either absent or greater than zero" do
    in_wedding(@wedding) do
      vendor = create_vendor
      assert_nil vendor.quoted_cents
      assert_violates("vendors_quoted_cents_check") { vendor.update_column(:quoted_cents, 0) }
    end
  end

  test "an installment amount must be greater than zero" do
    in_wedding(@wedding) do
      installment = create_contract.installments.first
      assert_violates("installments_amount_cents_check") { installment.update_column(:amount_cents, 0) }
    end
  end

  test "a contract cannot have two installments with the same number" do
    in_wedding(@wedding) do
      contract = create_contract
      duplicate = contract.installments.new(number: 1, amount_cents: 10, due_on: Date.current)
      assert_violates("index_installments_on_contract_id_and_number", ActiveRecord::RecordNotUnique) do
        duplicate.save(validate: false)
      end
    end
  end

  test "a category name is unique per wedding, ignoring case" do
    in_wedding(@wedding) do
      create_category(name: "Buffet")
      assert_violates("index_categories_on_wedding_and_name", ActiveRecord::RecordNotUnique) do
        Category.new(name: "BUFFET").save(validate: false)
      end
    end
  end

  test "the same category name is fine in another wedding" do
    other, = create_wedding(name: "Outro")
    in_wedding(@wedding) { create_category(name: "Buffet") }

    in_wedding(other) { assert create_category(name: "Buffet").persisted? }
  end

  test "a payment amount must be greater than zero" do
    in_wedding(@wedding) do
      payment = Payment.new(account: create_account, paid_on: Date.current, amount_cents: -1, payment_method: "pix")
      assert_violates("payments_amount_cents_check") { payment.save(validate: false) }
    end
  end

  test "a payment method outside the list is refused" do
    in_wedding(@wedding) do
      payment = Payment.new(account: create_account, paid_on: Date.current, amount_cents: 1, payment_method: "bitcoin")
      assert_violates("payments_payment_method_check") { payment.save(validate: false) }
    end
  end

  test "allocations cannot exceed the payment they come from" do
    in_wedding(@wedding) do
      first, second = create_contract(total_cents: 2_000_00, count: 2).installments
      payment = create_payment(account: create_account, amount_cents: 1_500_00, allocations: [ [ first, 1_000_00 ] ])
      over = payment.payment_allocations.new(installment: second, amount_cents: 500_01)

      assert_violates(/exceed the amount \(150000\) of payment/) { over.save(validate: false) }
    end
  end

  test "allocations cannot exceed the installment they settle" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      account = create_account
      create_payment(account: account, amount_cents: 600_00, allocations: [ [ installment, 600_00 ] ])
      second_payment = create_payment(account: account, amount_cents: 600_00)
      over = second_payment.payment_allocations.new(installment: installment, amount_cents: 400_01)

      assert_violates(/exceed the amount \(100000\) of installment/) { over.save(validate: false) }
    end
  end

  test "a payment cannot shrink below what is already allocated" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      payment = create_payment(account: create_account, amount_cents: 1_000_00, allocations: [ [ installment, 1_000_00 ] ])

      assert_violates(/exceed the amount \(99999\) of payment/) { payment.update_column(:amount_cents, 999_99) }
    end
  end

  test "an installment cannot shrink below what is already allocated" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      create_payment(account: create_account, amount_cents: 1_000_00, allocations: [ [ installment, 1_000_00 ] ])

      assert_violates(/exceed the amount \(99999\) of installment/) do
        installment.update_column(:amount_cents, 999_99)
      end
    end
  end

  test "an installment with a payment allocated cannot be deleted" do
    in_wedding(@wedding) do
      installment = create_contract(total_cents: 1_000_00, count: 1).installments.first
      create_payment(account: create_account, amount_cents: 100_00, allocations: [ [ installment, 100_00 ] ])

      assert_violates("fk_payment_allocations_installment_id", ActiveRecord::InvalidForeignKey) { installment.delete }
    end
  end

  # --- investments and bills -------------------------------------------------

  test "an account kind outside the list is refused: an investment is no longer an account" do
    in_wedding(@wedding) do
      account = create_account
      assert_violates("accounts_kind_check") { account.update_column(:kind, "investment") }
    end
  end

  test "a deposit into an investment must be greater than zero; yield may be negative but never zero" do
    in_wedding(@wedding) do
      investment = create_investment
      entry = ->(kind, cents) { investment.investment_entries.new(kind: kind, amount_cents: cents, occurred_on: Date.current) }

      assert_violates("investment_entries_amount_cents_check") { entry.("deposit", -1).save(validate: false) }
      assert_violates("investment_entries_amount_cents_check") { entry.("yield", 0).save(validate: false) }
      assert entry.("yield", -50_00).save(validate: false)
    end
  end

  test "an account entry cannot be deleted while an investment movement points at it" do
    in_wedding(@wedding) do
      investment = create_investment(account: create_account(balance_cents: 1_000_00))
      entry = Investments::Ledger.move!(investment: investment, kind: "deposit", amount_cents: 100_00,
        occurred_on: Date.current)

      assert_violates("fk_investment_entries_account_entry_id", ActiveRecord::InvalidForeignKey) do
        entry.account_entry.delete
      end
    end
  end

  test "a bill cannot end before it starts" do
    in_wedding(@wedding) do
      bill = create_bill(first_due_on: Date.new(2027, 1, 10))
      assert_violates("bills_ends_after_it_starts") { bill.update_column(:ends_on, Date.new(2027, 1, 9)) }
    end
  end

  test "a bill has one row per month at most, and the month is its first day" do
    in_wedding(@wedding) do
      bill = create_bill(first_due_on: Date.new(2027, 1, 10))
      bill.bill_occurrences.create!(month: Date.new(2027, 1, 1), amount_cents: 100)

      assert_violates("index_bill_occurrences_on_bill_id_and_month", ActiveRecord::RecordNotUnique) do
        bill.bill_occurrences.new(month: Date.new(2027, 1, 1), amount_cents: 200).save(validate: false)
      end
      assert_violates("bill_occurrences_month_is_first_day") do
        bill.bill_occurrences.new(month: Date.new(2027, 2, 10), amount_cents: 200).save(validate: false)
      end
    end
  end

  test "an attachment belongs to a contract or to a payment, never both or neither" do
    in_wedding(@wedding) do
      attachment = Attachment.new(storage_key: "k", filename: "a.pdf", content_type: "application/pdf", byte_size: 10)
      assert_violates("attachments_single_owner") { attachment.save(validate: false) }
    end
  end

  test "the audit log cannot be rewritten" do
    in_wedding(@wedding) do
      create_category
      event = AuditEvent.last

      # update_all goes straight to SQL: the model's own readonly? is not what
      # is being tested here.
      assert_violates("audit_events is append-only") do
        AuditEvent.where(id: event.id).update_all(summary: "nada aconteceu")
      end
    end
  end

  test "the audit log cannot be erased" do
    in_wedding(@wedding) do
      create_category

      assert_violates("audit_events is append-only") { AuditEvent.delete_all }
    end
  end

  test "an account kind outside the list is refused" do
    in_wedding(@wedding) do
      account = create_account
      assert_violates("accounts_kind_check") { account.update_column(:kind, "colchão") }
    end
  end

  test "a statement line is unique inside its account" do
    in_wedding(@wedding) do
      account = create_account
      statement_import = StatementImport.create!(account: account, filename: "a.ofx", file_format: "ofx")
      line = { account: account, posted_on: Date.current, amount_cents: -10, fingerprint: "same" }
      statement_import.statement_lines.create!(**line)

      assert_violates("index_statement_lines_on_account_id_and_fingerprint", ActiveRecord::RecordNotUnique) do
        statement_import.statement_lines.new(**line).save(validate: false)
      end
    end
  end

  test "a guest cannot confirm more people than the invitation covers" do
    in_wedding(@wedding) do
      guest = Guest.create!(name: "Tia Helena", party_size: 2)
      assert_violates("guests_confirmed_count_check") { guest.update_column(:confirmed_count, 3) }
    end
  end

  test "an e-mail is stored in lower case" do
    user = create_user
    # The model lower-cases the e-mail on the way in, so only raw SQL can try.
    assert_violates("users_email_lowercase") { User.where(id: user.id).update_all("email = upper(email)") }
  end

  test "a salary cannot be negative" do
    membership = @wedding.memberships.first
    assert_violates("memberships_monthly_salary_check") { membership.update_column(:monthly_salary_cents, -1) }
  end

  test "only who administers the wedding has a salary in it" do
    membership = @wedding.memberships.create!(user: create_user, role: "member")
    assert_violates("memberships_salary_only_for_owners") { membership.update_column(:monthly_salary_cents, 1) }
  end

  test "the other income cannot be negative" do
    assert_violates("weddings_other_income_check") { @wedding.update_column(:other_income_cents, -1) }
  end

  test "a wedding slug accepts only lower case letters, digits and hyphens" do
    assert_violates("weddings_slug_format") { @wedding.update_column(:slug, "Ana & Bruno") }
  end
end
