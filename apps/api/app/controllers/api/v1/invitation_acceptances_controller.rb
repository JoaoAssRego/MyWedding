module Api
  module V1
    # The other side of an invitation: whoever holds the token. Not
    # authenticated and not tenant-scoped — the token is the credential.
    class InvitationAcceptancesController < BaseController
      skip_before_action :authenticate!
      skip_around_action :within_tenant
      before_action :set_invitation

      rate_limit to: 20, within: 10.minutes, with: -> {
        render_error(:rate_limited, "Muitas tentativas. Tente de novo em alguns minutos.", status: :too_many_requests)
      }

      def show
        render_data({
          wedding_name: @invitation.wedding.name, email: @invitation.email,
          invited_by: @invitation.invited_by.name, account_exists: User.exists?(email: @invitation.email)
        })
      end

      # Three cases: already logged in as the invited e-mail; an account with
      # that e-mail exists (the password proves it is them); or a new account
      # is created with the name and password given.
      def create
        resume_session
        user = accepting_user
        return if performed?

        ApplicationRecord.transaction do
          @invitation.accept!(user)
          if Current.session&.user_id == user.id
            Current.session.update!(wedding_id: @invitation.wedding_id)
            Current.membership = user.memberships.find_by(wedding_id: @invitation.wedding_id)
          else
            start_session(user, wedding: @invitation.wedding)
          end
        end
        render_data(session_payload, status: :created)
      end

      private

      def set_invitation
        @invitation = Invitation.find_pending_by_token(params[:token])
        render_error(:invitation_not_found, "Convite inválido ou expirado.", status: :not_found) unless @invitation
      end

      def accepting_user
        return Current.user if Current.user&.email == @invitation.email

        existing = User.find_by(email: @invitation.email)
        if existing
          return existing if existing.authenticate(params[:password].to_s)

          render_error(:invalid_credentials, "Senha incorreta para #{@invitation.email}.", status: :unauthorized)
          return nil
        end

        User.create!(name: params[:name].to_s, email: @invitation.email, password: params[:password].to_s)
      end
    end
  end
end
