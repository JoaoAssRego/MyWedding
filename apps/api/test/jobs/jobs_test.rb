require "test_helper"

class JobsTest < ActiveJob::TestCase
  include ActionMailer::TestHelper

  TODAY = Date.new(2027, 1, 15)

  # --- CDI sync -------------------------------------------------------------

  def client_returning(body)
    requests = []
    client = Bcb::SgsClient.new(http: ->(uri) { requests << uri; body })
    [ client, requests ]
  end

  test "stores the rates published by the Central Bank" do
    client, requests = client_returning('[{"data":"13/01/2027","valor":"0.055131"},{"data":"14/01/2027","valor":"0.055200"}]')

    assert_equal 2, CdiSyncJob.new.perform(client: client, today: TODAY)
    assert_equal BigDecimal("0.0552"), CdiRate.find_by!(date: Date.new(2027, 1, 14)).daily_rate_percent
    assert_match "bcdata.sgs.12", requests.first.to_s
    assert_match "dataFinal=15%2F01%2F2027", requests.first.to_s
  end

  test "asks only for the days after the last one stored, and running twice changes nothing" do
    CdiRate.create!(date: Date.new(2027, 1, 13), daily_rate_percent: "0.05")
    client, requests = client_returning('[{"data":"14/01/2027","valor":"0.055200"}]')

    CdiSyncJob.new.perform(client: client, today: TODAY)
    CdiSyncJob.new.perform(client: client, today: TODAY)

    assert_match "dataInicial=14%2F01%2F2027", requests.first.to_s
    assert_equal 2, CdiRate.count
  end

  test "a failure at the Central Bank is logged, not raised" do
    client = Bcb::SgsClient.new(http: ->(_uri) { "<html>503</html>" })

    assert_equal 0, CdiSyncJob.new.perform(client: client, today: TODAY)
    assert_equal 0, CdiRate.count
  end

  # --- due date digest ------------------------------------------------------

  def wedding_with_due_installment(name:, due_on:)
    wedding, owner = create_wedding(name: name)
    in_wedding(wedding) { create_contract(total_cents: 900_00, count: 1, first_due_on: due_on) }
    [ wedding, owner ]
  end

  test "e-mails each member the installments that need attention" do
    wedding, owner = wedding_with_due_installment(name: "Ana & Bruno", due_on: TODAY + 2)
    partner = create_user(name: "Bruno")
    wedding.memberships.create!(user: partner, role: "member")
    silent = create_user(name: "Sem e-mail")
    wedding.memberships.create!(user: silent, role: "member", notify_due_digest: false)

    assert_emails 2 do
      DueDigestJob.new.perform(today: TODAY)
    end

    mail = ActionMailer::Base.deliveries.last
    assert_equal [ owner.email, partner.email ].sort, ActionMailer::Base.deliveries.last(2).flat_map(&:to).sort
    assert_equal "Ana & Bruno: 1 a vencer", mail.subject
    assert_match "R$ 900,00", mail.text_part.body.to_s
    assert_match "Gauss Fotografia", mail.html_part.body.to_s
  end

  test "running the job twice on the same day sends nothing new" do
    wedding_with_due_installment(name: "Ana & Bruno", due_on: TODAY - 1)

    assert_emails 1 do
      DueDigestJob.new.perform(today: TODAY)
      DueDigestJob.new.perform(today: TODAY)
    end
    assert_equal "Ana & Bruno: 1 em atraso", ActionMailer::Base.deliveries.last.subject
  end

  test "a wedding with nothing due gets no e-mail, and no wedding sees another's installments" do
    wedding_with_due_installment(name: "Longe", due_on: TODAY + 60)
    _, carla = wedding_with_due_installment(name: "Carla & Davi", due_on: TODAY + 1)

    assert_emails 1 do
      DueDigestJob.new.perform(today: TODAY)
    end
    assert_equal [ carla.email ], ActionMailer::Base.deliveries.last.to
    assert_match "Carla & Davi", ActionMailer::Base.deliveries.last.subject
  end
end
