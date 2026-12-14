module Api
  module V1
    class BalanceSnapshotsController < BaseController
      def index
        snapshots = BalanceSnapshot.order(observed_on: :desc, id: :desc)
        snapshots = snapshots.where(account_id: params[:account_id]) if params[:account_id].present?
        render_data(snapshots.limit(MAX_PER_PAGE).map { |snapshot| Serialize.balance_snapshot(snapshot) })
      end

      def create
        # The account is looked up, not mass-assigned: Account.find goes through
        # the tenant scope, so an id from another wedding is a plain 404.
        snapshot = Account.find(params[:account_id]).balance_snapshots.create!(
          params.permit(:observed_on, :balance_cents, :note)
        )
        render_data(Serialize.balance_snapshot(snapshot), status: :created)
      end

      def update
        snapshot = BalanceSnapshot.find(params[:id])
        snapshot.update!(params.permit(:observed_on, :balance_cents, :note))
        render_data(Serialize.balance_snapshot(snapshot))
      end

      def destroy
        BalanceSnapshot.find(params[:id]).destroy!
        head :no_content
      end
    end
  end
end
