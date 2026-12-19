require "test_helper"

class MembersAndInvitationsTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper

  setup do
    @wedding, @owner = create_wedding(name: "Ana & Bruno")
    sign_in @owner
  end

  # The token is only ever in the e-mail link and in the creation response.
  def invite(email)
    api_post "/invitations", email: email
    assert_response :created
    data["accept_path"].delete_prefix("/convite/")
  end

  test "inviting sends an e-mail with the link, and stores only the digest of the token" do
    token = nil
    assert_emails(1) { token = invite("Bruno@Example.com") }
    mail = ActionMailer::Base.deliveries.last

    assert_equal [ "bruno@example.com" ], mail.to
    assert_match "/convite/#{token}", mail.text_part.body.to_s
    assert_match "Ana & Bruno", mail.subject
    refute_equal token, Invitation.last.token_digest
    refute_includes Invitation.last.attributes.values.map(&:to_s), token
  end

  test "a new person accepts with a name and a password, and lands inside the wedding" do
    token = invite("bruno@example.com")
    reset!

    api_get "/invitations/by_token/#{token}"
    assert_response :ok
    assert_equal [ "Ana & Bruno", "bruno@example.com", false ], data.values_at("wedding_name", "email", "account_exists")

    api_post "/invitations/by_token/#{token}/accept", name: "Bruno Lima", password: "senha-do-bruno"
    assert_response :created
    assert_equal "member", data["role"]
    assert_equal "Ana & Bruno", data["wedding"]["name"]

    api_get "/categories"
    assert_response :ok
  end

  test "an invitation works once" do
    token = invite("bruno@example.com")
    reset!
    api_post "/invitations/by_token/#{token}/accept", name: "Bruno Lima", password: "senha-do-bruno"
    reset!

    api_post "/invitations/by_token/#{token}/accept", name: "Outro", password: "outra-senha-1"
    assert_response :not_found
    assert_equal "invitation_not_found", error["code"]
  end

  test "an expired invitation is refused" do
    token = invite("bruno@example.com")
    Invitation.update_all(expires_at: 1.minute.ago)
    reset!

    api_get "/invitations/by_token/#{token}"
    assert_response :not_found
  end

  test "someone who already has an account proves it with their password" do
    bruno = create_user(name: "Bruno", email: "bruno@example.com")
    token = invite(bruno.email)
    reset!

    api_post "/invitations/by_token/#{token}/accept", password: "errada"
    assert_response :unauthorized
    assert_equal 1, @wedding.memberships.count

    api_post "/invitations/by_token/#{token}/accept", password: Builders::PASSWORD
    assert_response :created
    assert_equal 2, @wedding.memberships.count
  end

  test "inviting someone twice, or someone who is already a member, is refused" do
    invite("bruno@example.com")
    api_post "/invitations", email: "bruno@example.com"
    assert_response :unprocessable_content
    assert_equal [ "já tem um convite pendente" ], error["fields"]["email"]

    api_post "/invitations", email: @owner.email
    assert_response :unprocessable_content
    assert_equal [ "já participa deste casamento" ], error["fields"]["email"]
  end

  test "only an owner invites, removes members or changes the wedding" do
    member = create_user(name: "Bruno")
    @wedding.memberships.create!(user: member, role: "member")
    reset!
    sign_in member

    api_post "/invitations", email: "x@example.com"
    assert_response :forbidden
    api_patch "/wedding", name: "Tomado"
    assert_response :forbidden
    api_delete "/members/#{@wedding.memberships.find_by!(user: @owner).id}"
    assert_response :forbidden

    api_post "/categories", name: "Buffet"
    assert_response :created
  end

  test "the last owner cannot be removed or demoted" do
    membership_id = @wedding.memberships.find_by!(user: @owner).id

    api_delete "/members/#{membership_id}"
    assert_response :conflict
    assert_equal "last_owner", error["code"]

    api_patch "/members/#{membership_id}", role: "member"
    assert_response :conflict
  end

  test "a member chooses whether to receive the due date e-mail" do
    membership_id = @wedding.memberships.find_by!(user: @owner).id
    api_patch "/members/#{membership_id}", notify_due_digest: false

    assert_response :ok
    assert_equal false, data["notify_due_digest"]
  end

  test "each one in the couple records their own salary, never the other's" do
    partner = @wedding.memberships.create!(user: create_user(name: "Bruno Lima"), role: "owner")
    own_id = @wedding.memberships.find_by!(user: @owner).id

    api_patch "/members/#{own_id}", monthly_salary_cents: 6_500_00
    assert_response :ok
    assert_equal 6_500_00, data["monthly_salary_cents"]

    api_patch "/members/#{partner.id}", monthly_salary_cents: 1
    assert_response :forbidden
    assert_nil partner.reload.monthly_salary_cents
  end

  test "someone invited to help has no salary to record" do
    member = create_user
    membership = @wedding.memberships.create!(user: member, role: "member")
    sign_in member

    api_patch "/members/#{membership.id}", monthly_salary_cents: 1_000_00
    assert_response :forbidden
  end

  test "a negative salary is a 422 on the field" do
    api_patch "/members/#{@wedding.memberships.find_by!(user: @owner).id}", monthly_salary_cents: -1

    assert_response :unprocessable_content
    assert_equal %w[monthly_salary_cents], error["fields"].keys
  end

  test "the couple sees each salary; someone invited to help sees none" do
    @wedding.memberships.find_by!(user: @owner).update!(monthly_salary_cents: 6_500_00)
    member = create_user
    @wedding.memberships.create!(user: member, role: "member")

    api_get "/members"
    assert_equal [ 6_500_00, nil ], data.map { |person| person["monthly_salary_cents"] }

    sign_in member
    api_get "/members"
    assert(data.none? { |person| person.key?("monthly_salary_cents") })
  end

  test "who stops administering the wedding takes their salary out of the income" do
    partner = @wedding.memberships.create!(user: create_user, role: "owner", monthly_salary_cents: 4_000_00)

    api_patch "/members/#{partner.id}", role: "member"

    assert_response :ok
    assert_nil partner.reload.monthly_salary_cents
    assert_nil @wedding.reload.monthly_income_cents
  end

  test "a user with two weddings switches between them" do
    api_post "/weddings", name: "Casamento da prima"
    assert_response :created
    assert_equal "Casamento da prima", data["wedding"]["name"]
    assert_equal 2, data["memberships"].size
    api_post "/categories", name: "Só da prima"

    api_put "/session/wedding", wedding_id: @wedding.id
    assert_response :ok
    api_get "/categories"
    assert_empty data
  end

  test "the wedding settings are validated" do
    api_patch "/wedding", slug: "Não Pode", alert_days_ahead: 0

    assert_response :unprocessable_content
    assert_equal %w[alert_days_ahead slug], error["fields"].keys.sort
  end
end
