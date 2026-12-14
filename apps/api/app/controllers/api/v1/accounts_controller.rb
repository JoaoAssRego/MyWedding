module Api
  module V1
    class AccountsController < BaseController
      def index
        balances = ::Reports::AccountBalances.call(wedding: Current.wedding)
        accounts = Account.order(:archived_at, Arel.sql("lower(name)"))
        render_data(accounts.map { |account| Serialize.account(account, balance: balances[account.id]) })
      end

      def show
        render_account(Account.find(params[:id]))
      end

      def create
        account = Account.create!(account_params)
        if params[:opening_balance_cents].present?
          account.balance_snapshots.create!(
            observed_on: Date.current, balance_cents: params[:opening_balance_cents], note: "Saldo inicial"
          )
        end
        render_account(account, status: :created)
      end

      def update
        account = Account.find(params[:id])
        account.assign_attributes(account_params)
        account.archived_at = (params[:archived] ? Time.current : nil) if params.key?(:archived)
        account.save!
        render_account(account)
      end

      def destroy
        Account.find(params[:id]).destroy!
        head :no_content
      end

      private

      def account_params
        params.permit(:name, :kind, :institution, :yield_kind, :yield_rate_bps, :monthly_contribution_cents)
      end

      def render_account(account, status: :ok)
        balance = ::Reports::AccountBalances.call(wedding: Current.wedding)[account.id]
        render_data(Serialize.account(account, balance: balance), status: status)
      end
    end
  end
end
