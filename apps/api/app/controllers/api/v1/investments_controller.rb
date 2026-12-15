module Api
  module V1
    class InvestmentsController < BaseController
      def index
        investments = Investment.includes(:account).order(:archived_at, Arel.sql("lower(investments.name)"))
        investments = investments.where(account_id: params[:account_id]) if params[:account_id].present?
        render_data(investments.map { |investment| serialize(investment) })
      end

      def show
        render_data(serialize(Investment.find(params[:id])))
      end

      # POST /investments — opening_balance_cents is what is already invested
      # today. It does not come out of the account's cash: it was never there.
      def create
        # The account is looked up, not mass-assigned: Account.find goes through
        # the tenant scope, so an id from another wedding is a plain 404.
        investment = Account.find(params[:account_id]).investments.create!(investment_params)
        if params[:opening_balance_cents].to_i.positive?
          ::Investments::Ledger.move!(
            investment: investment, kind: "deposit", amount_cents: params[:opening_balance_cents],
            occurred_on: Date.current, description: "Valor inicial", through_account: false
          )
        end
        render_data(serialize(investment), status: :created)
      end

      def update
        investment = Investment.find(params[:id])
        investment.assign_attributes(investment_params)
        investment.archived_at = (params[:archived] ? Time.current : nil) if params.key?(:archived)
        investment.save!
        render_data(serialize(investment))
      end

      def destroy
        Investment.find(params[:id]).destroy!
        head :no_content
      end

      # POST /investments/:id/value — the value read at the bank today. The
      # difference from the ledger becomes a yield entry.
      def set_value
        investment = Investment.find(params[:id])
        ::Investments::Ledger.set_value!(
          investment: investment, value_cents: params[:value_cents],
          observed_on: parse_date_param(:observed_on) || Date.current
        )
        render_data(serialize(investment))
      end

      private

      def investment_params
        params.permit(:name, :kind, :yield_kind, :yield_rate_bps, :monthly_contribution_cents)
      end

      def serialize(investment)
        Serialize.investment(investment, balance: balances[investment.id])
      end

      def balances
        ::Reports::InvestmentBalances.call(wedding: Current.wedding)
      end
    end
  end
end
