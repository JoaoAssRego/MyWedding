module Api
  module V1
    class AccountsController < BaseController
      def index
        accounts = Account.order(:archived_at, Arel.sql("lower(name)"))
        render_data(accounts.map { |account| serialize(account) })
      end

      def show
        render_data(serialize(Account.find(params[:id])))
      end

      def create
        account = Account.create!(account_params)
        if params[:opening_balance_cents].present?
          account.balance_snapshots.create!(
            observed_on: Date.current, balance_cents: params[:opening_balance_cents], note: "Saldo inicial"
          )
        end
        render_data(serialize(account), status: :created)
      end

      def update
        account = Account.find(params[:id])
        account.assign_attributes(account_params)
        account.archived_at = (params[:archived] ? Time.current : nil) if params.key?(:archived)
        account.save!
        render_data(serialize(account))
      end

      def destroy
        Account.find(params[:id]).destroy!
        head :no_content
      end

      private

      def account_params
        params.permit(:name, :kind, :institution)
      end

      def serialize(account)
        Serialize.account(account, balance: balances[account.id], invested_cents: invested[account.id] || 0)
      end

      def balances
        @balances ||= ::Reports::AccountBalances.call(wedding: Current.wedding)
      end

      # { account_id => what its active investments hold today }
      def invested
        @invested ||= begin
          held = ::Reports::InvestmentBalances.call(wedding: Current.wedding)
          Investment.active.pluck(:id, :account_id).each_with_object(Hash.new(0)) do |(id, account_id), sums|
            sums[account_id] += held[id]&.balance_cents || 0
          end
        end
      end
    end
  end
end
