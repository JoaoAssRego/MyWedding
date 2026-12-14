class InvitationMailer < ApplicationMailer
  # The raw token exists only in this link; the database keeps its digest.
  def invite(invitation, token)
    @invitation = invitation
    @wedding = invitation.wedding
    @inviter = invitation.invited_by
    @url = web_url("/convite/#{token}")

    mail to: invitation.email, subject: "#{@inviter.name} convidou você para organizar #{@wedding.name}"
  end
end
