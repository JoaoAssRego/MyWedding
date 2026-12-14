module Api
  module V1
    # Signing up creates three things at once: the user, their wedding and the
    # membership that makes them its owner.
    class RegistrationsController < BaseController
      skip_before_action :authenticate!
      skip_around_action :within_tenant

      rate_limit to: 10, within: 10.minutes, with: -> { render_rate_limited }

      def create
        unless Rails.configuration.x.allow_signup
          return render_error(:signup_disabled, "O cadastro está fechado.", status: :forbidden)
        end

        user = nil
        ApplicationRecord.transaction do
          user = User.create!(params.permit(:name, :email, :password))
          wedding = Wedding.create!(wedding_params)
          wedding.memberships.create!(user: user, role: "owner")
          start_session(user, wedding: wedding)
        end
        render_data(session_payload, status: :created)
      end

      private

      def wedding_params
        attributes = params.fetch(:wedding, {}).permit(:name, :wedding_date)
        attributes[:name] = "Nosso casamento" if attributes[:name].blank?
        attributes
      end

      def render_rate_limited
        render_error(:rate_limited, "Muitas tentativas. Tente de novo em alguns minutos.", status: :too_many_requests)
      end
    end
  end
end
