module Api
  module V1
    class WeddingsController < BaseController
      before_action :require_owner!, only: :update
      # Creating a wedding must work for someone who has none (yet, or anymore).
      skip_around_action :within_tenant, only: :create

      def show
        render_data(Serialize.wedding(Current.wedding))
      end

      def update
        Current.wedding.update!(wedding_params)
        render_data(Serialize.wedding(Current.wedding))
      end

      # POST /weddings — a second wedding for the same user (a planner, or a
      # couple helping friends). Becomes the session's wedding.
      def create
        wedding = Wedding.create!(params.permit(:name, :wedding_date))
        membership = wedding.memberships.create!(user: Current.user, role: "owner")
        Current.session.update!(wedding_id: wedding.id)
        Current.membership = membership
        render_data(session_payload, status: :created)
      end

      private

      def wedding_params
        params.permit(:name, :slug, :wedding_date, :alert_days_ahead, :manual_cdi_annual_bps, :public_enabled,
          :public_headline, :public_message, :venue_name, :venue_address, :ceremony_at, :monthly_income_cents)
      end
    end
  end
end
