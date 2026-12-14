module Api
  module V1
    class InstallmentsController < BaseController
      # GET /installments?status=open|pending|partial|paid|overdue&due_from=&due_to=&contract_id=
      def index
        installments = Installment.with_paid.includes(contract: :vendor).order(:due_on, :id)
        installments = installments.where(contract_id: params[:contract_id]) if params[:contract_id].present?
        if (from = parse_date_param(:due_from))
          installments = installments.where(installments: { due_on: from.. })
        end
        if (to = parse_date_param(:due_to))
          installments = installments.where(installments: { due_on: ..to })
        end
        installments = filter_by_status(installments, params[:status])

        render_data(installments.map { |installment| Serialize.installment(installment, with_contract: true) })
      end

      def show
        installment = Installment.with_paid.includes(contract: :vendor).find(params[:id])
        render_data(Serialize.installment(installment, with_contract: true))
      end

      # Only the due date moves freely. Amounts change through the contract's
      # schedule, which keeps the sum equal to the total.
      def update
        installment = Installment.find(params[:id])
        installment.update!(params.permit(:due_on))
        show
      end

      private

      # The status is derived, so the filter is the same derivation written in
      # SQL (see InstallmentStatus for the Ruby version).
      def filter_by_status(scope, status)
        today = Date.current
        paid = "COALESCE(paid.cents, 0)"
        case status
        when nil, "" then scope
        when "open" then scope.open
        when "paid" then scope.where("#{paid} >= installments.amount_cents")
        when "overdue" then scope.open.where(installments: { due_on: ...today })
        when "partial" then scope.open.where("#{paid} > 0").where(installments: { due_on: today.. })
        when "pending" then scope.where("#{paid} = 0").where(installments: { due_on: today.. })
        else raise ApplicationError.new(:invalid_status, "Status desconhecido: #{status}.", status: :bad_request)
        end
      end
    end
  end
end
