module Api
  module V1
    class PaymentsController < BaseController
      INCLUDES = [ :account, :vendor, :category, :statement_line,
        { payment_allocations: { installment: { contract: :vendor } } } ].freeze

      def index
        payments = Payment.includes(INCLUDES).order(paid_on: :desc, id: :desc)
        payments = payments.where(account_id: params[:account_id]) if params[:account_id].present?
        if (from = parse_date_param(:paid_from))
          payments = payments.where(paid_on: from..)
        end
        if (to = parse_date_param(:paid_to))
          payments = payments.where(paid_on: ..to)
        end
        page, meta = paginate(payments)

        render_data(page.map { |payment| Serialize.payment(payment) }, meta: meta)
      end

      def show
        render_payment(Payment.find(params[:id]))
      end

      # POST /payments
      #   { account_id, paid_on, amount_cents, payment_method, description, notes,
      #     vendor_id, category_id,
      #     allocations: [ { installment_id, amount_cents }, ... ] }
      def create
        payment = Payments::Record.create!(attributes: payment_params, allocations: allocation_params || [])
        render_payment(payment, status: :created)
      end

      # Allocations are replaced only when the key is sent.
      def update
        payment = Payment.find(params[:id])
        Payments::Record.update!(payment, attributes: payment_params, allocations: allocation_params)
        render_payment(payment)
      end

      def destroy
        Payment.find(params[:id]).destroy!
        head :no_content
      end

      private

      # The account is looked up, not mass-assigned: Account.find goes through
      # the tenant scope, so an id from another wedding is a plain 404.
      def payment_params
        attributes = params.permit(:vendor_id, :category_id, :paid_on, :amount_cents, :payment_method,
          :description, :notes).to_h
        attributes[:account] = Account.find(params[:account_id]) if params[:account_id].present?
        attributes
      end

      def allocation_params
        return nil unless params.key?(:allocations)

        params.permit(allocations: %i[installment_id amount_cents]).fetch(:allocations, []).map(&:to_h)
      end

      def render_payment(payment, status: :ok)
        render_data(Serialize.payment(Payment.includes(INCLUDES).find(payment.id)), status: status)
      end
    end
  end
end
