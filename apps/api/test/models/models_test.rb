require "test_helper"

class ModelsTest < ActiveSupport::TestCase
  setup do
    @wedding, @owner = create_wedding(name: "Ana & Bruno")
  end

  test "a wedding gets a slug from its name" do
    assert_equal "ana-bruno", @wedding.slug
  end

  test "a second wedding with the same name gets a different slug" do
    other, = create_wedding(name: "Ana & Bruno")

    assert_equal "ana-bruno-2", other.slug
  end

  test "a user e-mail is normalized and unique" do
    create_user(email: "  Ana@Example.COM ")
    duplicate = User.new(name: "Outra", email: "ana@example.com", password: "senha-de-teste")

    assert_equal "ana@example.com", User.find_by!(email: "ana@example.com").email
    refute duplicate.valid?
    assert duplicate.errors.of_kind?(:email, :taken)
  end

  test "a password needs eight characters" do
    user = User.new(name: "Ana", email: "ana2@example.com", password: "curta")

    refute user.valid?
    assert user.errors.of_kind?(:password, :too_short)
  end

  test "a session is found by its token and only the digest is stored" do
    session, token = Session.start!(user: @owner, wedding: @wedding)

    assert_equal session, Session.find_by_token(token)
    refute_equal token, session.token_digest
    assert_nil Session.find_by_token("wrong")
  end

  test "an expired session is not found" do
    session, token = Session.start!(user: @owner, wedding: @wedding)
    session.update!(expires_at: 1.minute.ago)

    assert_nil Session.find_by_token(token)
  end

  test "the installment status is derived from allocations and the calendar" do
    in_wedding(@wedding) do
      contract = create_contract(total_cents: 3_000_00, count: 3, first_due_on: Date.current - 40)
      overdue, due_soon, later = contract.installments
      account = create_account
      create_payment(account: account, amount_cents: 400_00, allocations: [ [ later, 400_00 ] ])

      statuses = Installment.with_paid.order(:number).map(&:status)
      assert_equal %w[overdue overdue partial], statuses
      assert_equal 400_00, Installment.with_paid.find(later.id).paid_cents

      create_payment(account: account, amount_cents: 1_000_00, allocations: [ [ overdue, 1_000_00 ] ])
      assert_equal "paid", Installment.with_paid.find(overdue.id).status
      assert_equal "overdue", due_soon.status
    end
  end

  test "a guest gets a readable invite code" do
    in_wedding(@wedding) do
      guest = Guest.create!(name: "Tia Helena")

      assert_match(/\A[A-Z2-9]{6}\z/, guest.invite_code)
      refute_match(/[01OIL]/, guest.invite_code)
    end
  end

  test "declining an RSVP zeroes the confirmed count" do
    in_wedding(@wedding) do
      guest = Guest.create!(name: "Família Tanaka", party_size: 4)
      guest.respond!(status: "confirmed", confirmed_count: 3)
      assert_equal 3, guest.confirmed_count

      guest.respond!(status: "declined")
      assert_equal 0, guest.confirmed_count
      assert_equal "declined", guest.rsvp_status
    end
  end

  test "every change to a tenant record is written to the audit log" do
    Current.user = @owner
    in_wedding(@wedding) do
      category = create_category(name: "Flores")
      category.update!(name: "Flores e folhagens")
      category.destroy!

      events = AuditEvent.where(auditable_type: "Category", auditable_id: category.id).order(:id)
      assert_equal %w[create update destroy], events.map(&:action)
      assert_equal [ "Flores", "Flores e folhagens" ], events.second.changeset["name"]
      assert_equal [ @owner.id ], events.map(&:user_id).uniq
    end
  end

  test "an update that changes nothing writes no audit event" do
    in_wedding(@wedding) do
      category = create_category
      assert_no_difference -> { AuditEvent.count } do
        category.update!(name: category.name)
      end
    end
  end
end
