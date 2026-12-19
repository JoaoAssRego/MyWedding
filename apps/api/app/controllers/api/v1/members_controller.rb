module Api
  module V1
    class MembersController < BaseController
      before_action :require_owner!, only: :destroy

      def index
        memberships = Current.wedding.memberships.includes(:user).order(:created_at)
        render_data(memberships.map { |membership| Serialize.membership(membership, viewer: Current.membership) })
      end

      # A member changes their own e-mail preference; an owner changes roles
      # and their own salary, never someone else's.
      def update
        membership = Current.wedding.memberships.find(params[:id])
        own = membership.user_id == Current.user.id
        if params.key?(:notify_due_digest)
          return render_forbidden unless own

          membership.notify_due_digest = params[:notify_due_digest]
        end
        if params.key?(:monthly_salary_cents)
          return render_forbidden unless own && Current.membership.owner?

          membership.monthly_salary_cents = params[:monthly_salary_cents]
        end
        if params.key?(:role)
          return render_forbidden unless Current.membership.owner?

          ensure_not_last_owner!(membership) if params[:role] != "owner"
          membership.role = params[:role]
        end
        membership.save!
        render_data(Serialize.membership(membership, viewer: Current.membership))
      end

      def destroy
        membership = Current.wedding.memberships.find(params[:id])
        ensure_not_last_owner!(membership)
        membership.destroy!
        Session.where(user_id: membership.user_id, wedding_id: membership.wedding_id).update_all(wedding_id: nil)
        head :no_content
      end

      private

      def ensure_not_last_owner!(membership)
        return unless membership.last_owner?

        raise ApplicationError.new(:last_owner, "O casamento precisa de pelo menos uma pessoa administrando.",
          status: :conflict)
      end

      def render_forbidden
        render_error(:forbidden, "Você não pode alterar isso.", status: :forbidden)
      end
    end
  end
end
