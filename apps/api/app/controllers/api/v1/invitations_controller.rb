module Api
  module V1
    class InvitationsController < BaseController
      before_action :require_owner!

      def index
        invitations = Current.wedding.invitations.pending.includes(:invited_by).order(:created_at)
        render_data(invitations.map { |invitation| Serialize.invitation(invitation) })
      end

      def create
        invitation, token = Invitation.issue!(
          wedding: Current.wedding, invited_by: Current.user, email: params[:email].to_s,
          role: params[:role].presence || "member"
        )
        deliver(invitation, token)
        # The link is also returned once, so the owner can send it by hand
        # when e-mail is not configured.
        render_data(Serialize.invitation(invitation).merge(accept_path: "/convite/#{token}"), status: :created)
      end

      def destroy
        Current.wedding.invitations.find(params[:id]).destroy!
        head :no_content
      end

      private

      # Sent in the request, not through the job queue: a queued job would
      # write the raw token to the jobs table, and only its digest may rest in
      # the database. A mail failure does not undo the invitation.
      def deliver(invitation, token)
        InvitationMailer.invite(invitation, token).deliver_now
      rescue StandardError => error
        Rails.logger.error("Invitation e-mail failed: #{error.class}: #{error.message}")
      end
    end
  end
end
