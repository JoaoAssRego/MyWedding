module Api
  module V1
    class GuestsController < BaseController
      def index
        guests = Guest.order(Arel.sql("lower(name)"))
        guests = guests.where(rsvp_status: params[:rsvp_status]) if params[:rsvp_status].present?
        render_data(guests.map { |guest| Serialize.guest(guest) })
      end

      def show
        render_data(Serialize.guest(Guest.find(params[:id])))
      end

      def create
        guest = Guest.create!(guest_params)
        render_data(Serialize.guest(guest), status: :created)
      end

      def update
        guest = Guest.find(params[:id])
        guest.assign_attributes(guest_params)
        guest.responded_at = Time.current if guest.rsvp_status_changed? && guest.rsvp_status != "pending"
        guest.save!
        render_data(Serialize.guest(guest))
      end

      def destroy
        Guest.find(params[:id]).destroy!
        head :no_content
      end

      private

      def guest_params
        params.permit(:name, :email, :phone, :group_name, :party_size, :rsvp_status, :confirmed_count, :notes)
      end
    end
  end
end
