module Api
  module V1
    # The logged-in user's own account.
    class ProfilesController < BaseController
      skip_around_action :within_tenant

      def update
        user = Current.user
        if params[:password].present?
          unless user.authenticate(params[:current_password].to_s)
            raise ApplicationError.new(:invalid_credentials, "A senha atual não confere.",
              fields: { current_password: [ "não confere" ] })
          end

          user.password = params[:password]
        end
        user.assign_attributes(params.permit(:name, :email))
        user.save!
        # Changing the password logs out every other device.
        user.sessions.where.not(id: Current.session.id).destroy_all if params[:password].present?
        render_data(session_payload)
      end
    end
  end
end
