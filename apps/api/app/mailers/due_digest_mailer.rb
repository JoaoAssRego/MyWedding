class DueDigestMailer < ApplicationMailer
  helper_method :brl

  # installments: loaded with paid_cents, contract and vendor.
  def digest(wedding:, user:, installments:, today:)
    @wedding = wedding
    @user = user
    @today = today
    @overdue = installments.select { |installment| installment.due_on < today }
    @upcoming = installments - @overdue
    @url = web_url("/parcelas")

    mail to: user.email, subject: subject_line
  end

  private

  def subject_line
    parts = []
    parts << "#{@overdue.size} em atraso" if @overdue.any?
    parts << "#{@upcoming.size} a vencer" if @upcoming.any?
    "#{@wedding.name}: #{parts.join(' e ')}"
  end

  def brl(cents)
    Money.from_cents(cents).to_s
  end
end
