module Api
  module V1
    class ContractsController < BaseController
      def index
        contracts = Contract.includes(:vendor, :category).order(created_at: :desc, id: :desc)
        contracts = contracts.where(vendor_id: params[:vendor_id]) if params[:vendor_id].present?
        contracts = contracts.where(category_id: params[:category_id]) if params[:category_id].present?
        contracts = contracts.to_a
        installments = installments_by_contract(contracts.map(&:id))

        render_data(contracts.map { |contract| Serialize.contract(contract, installments: installments[contract.id]) })
      end

      def show
        render_contract(Contract.find(params[:id]))
      end

      # POST /contracts
      #   { vendor_id, category_id, description, total_cents, signed_on, notes,
      #     schedule: { installment_count, first_due_on, interval_months }
      #            or { installments: [ { amount_cents, due_on }, ... ] } }
      def create
        contract = Contracts::Create.call(attributes: contract_params, schedule: schedule_params)
        render_contract(contract, status: :created)
      end

      # The total is not editable here: changing it means a new schedule
      # (PUT /contracts/:id/installments).
      def update
        contract = Contract.find(params[:id])
        contract.update!(contract_params.except(:total_cents))
        render_contract(contract)
      end

      def destroy
        contract = Contract.find(params[:id])
        if PaymentAllocation.joins(:installment).exists?(installments: { contract_id: contract.id })
          raise ApplicationError.new(:contract_has_payments,
            "Este contrato já tem pagamentos e não pode ser excluído.", status: :conflict)
        end

        contract.destroy!
        head :no_content
      end

      # PUT /contracts/:id/installments — replace the whole schedule,
      # optionally with a new total.
      def reschedule
        contract = Contract.lock.find(params[:id])
        contract.update!(total_cents: params[:total_cents]) if params[:total_cents].present?
        Contracts::Schedule.replace!(contract, schedule: schedule_params)
        render_contract(contract)
      end

      private

      def contract_params
        params.permit(:vendor_id, :category_id, :description, :total_cents, :signed_on, :notes)
      end

      def schedule_params
        params.fetch(:schedule, {}).permit(
          :installment_count, :first_due_on, :interval_months, installments: %i[amount_cents due_on]
        ).to_h
      end

      def installments_by_contract(contract_ids)
        grouped = Installment.with_paid.where(contract_id: contract_ids).order(:number).group_by(&:contract_id)
        Hash.new { |hash, key| hash[key] = [] }.merge(grouped)
      end

      def render_contract(contract, status: :ok)
        installments = installments_by_contract([ contract.id ])[contract.id]
        render_data(Serialize.contract(contract, installments: installments), status: status)
      end
    end
  end
end
