module Api
  module V1
    class SessionsController < BaseController
      skip_before_action :authenticate!, only: :create
      skip_around_action :within_tenant

      rate_limit to: 10, within: 3.minutes, only: :create, with: -> { render_rate_limited }

      # GET /session — who am I, and which wedding am I looking at?
      def show
        render_data(session_payload)
      end

      # POST /session — log in.
      def create
        # authenticate_by runs the password hash even when the e-mail does not
        # exist, so the response time does not reveal which e-mails are users.
        user = User.authenticate_by(email: params[:email].to_s, password: params[:password].to_s)
        return render_error(:invalid_credentials, "E-mail ou senha incorretos.", status: :unauthorized) unless user

        start_session(user)
        render_data(session_payload, status: :created)
      end

      # DELETE /session — log out.
      def destroy
        end_session
        head :no_content
      end

      # PUT /session/wedding — switch to another wedding the user belongs to.
      # The id comes from the client, but it is only accepted when a
      # membership proves the user belongs there.
      def switch_wedding
        membership = Current.user.memberships.find_by(wedding_id: params[:wedding_id])
        return render_not_found unless membership

        Current.session.update!(wedding_id: membership.wedding_id)
        Current.membership = membership
        render_data(session_payload)
      end

      private

      def render_rate_limited
        render_error(:rate_limited, "Muitas tentativas. Tente de novo em alguns minutos.", status: :too_many_requests)
      end
    end
  end
end
