module Api
  module V1
    class StatementLinesController < BaseController
      before_action :set_line, except: :index

      # GET /statement_lines?statement_import_id=&account_id=&posted_on=&state=pending|matched|ignored
      def index
        lines = StatementLine.order(:posted_on, :id)
        lines = lines.where(statement_import_id: params[:statement_import_id]) if params[:statement_import_id].present?
        lines = lines.where(account_id: params[:account_id]) if params[:account_id].present?
        if (day = parse_date_param(:posted_on))
          lines = lines.where(posted_on: day)
        end
        lines = filter_by_state(lines, params[:state])
        page, meta = paginate(lines)

        render_data(page.map { |line| serialize(line) }, meta: meta)
      end

      # POST /statement_lines/:id/match { payment_id } or { account_entry_id }
      def match
        payment = params[:payment_id].present? ? Payment.find(params[:payment_id]) : nil
        entry = params[:account_entry_id].present? ? AccountEntry.find(params[:account_entry_id]) : nil
        Statements::Reconcile.match!(@line, payment: payment, account_entry: entry)
        render_data(serialize(@line))
      end

      def unmatch
        Statements::Reconcile.unmatch!(@line)
        render_data(serialize(@line))
      end

      def ignore
        Statements::Reconcile.ignore!(@line)
        render_data(serialize(@line))
      end

      # The line is a deposit or withdrawal nobody recorded: record it.
      def create_entry
        Statements::Reconcile.create_entry_from!(@line, description: params[:description])
        render_data(serialize(@line), status: :created)
      end

      # The line is a payment nobody recorded: record it from the bank's date
      # and amount, with the allocations given, and reconcile in one step.
      def create_payment
        unless @line.debit?
          raise ApplicationError.new(:invalid_match, "Só uma saída do extrato pode virar pagamento.")
        end

        attributes = params.permit(:vendor_id, :category_id, :payment_method, :description, :notes).to_h.merge(
          account_id: @line.account_id, paid_on: @line.posted_on, amount_cents: @line.amount_cents.abs
        )
        attributes[:description] = @line.description&.truncate(200) if attributes[:description].blank?
        allocations = params.permit(allocations: %i[installment_id amount_cents]).fetch(:allocations, []).map(&:to_h)

        payment = Payments::Record.create!(attributes: attributes, allocations: allocations)
        Statements::Reconcile.match!(@line, payment: payment)
        render_data(serialize(@line), status: :created)
      end

      # The line is a bill of the house being paid. Either one already
      # registered, { bill_id:, month: "2027-01" }, or a new one,
      # { description:, category:, recurrence:, first_due_on: }, whose usual
      # amount starts as the line's.
      def pay_bill
        if params[:bill_id].present?
          bill = Bill.find(params[:bill_id])
          month = parse_month_param(:month)
          raise ApplicationError.new(:invalid_month, "Informe o mês da despesa.", status: :bad_request) if month.nil?
        else
          bill = Bill.new(params.permit(:description, :category, :recurrence, :first_due_on))
          bill.amount_cents = @line.amount_cents.abs
        end

        Statements::Reconcile.pay_bill!(@line, bill: bill, month: month)
        render_data(serialize(@line), status: :created)
      end

      private

      def set_line
        @line = StatementLine.find(params[:id])
      end

      def serialize(line)
        suggestions = line.state == "pending" ? Statements::Reconcile.suggestions_for(line) : nil
        Serialize.statement_line(line, suggestions: suggestions)
      end

      def filter_by_state(scope, state)
        case state
        when nil, "" then scope
        when "pending" then scope.unresolved
        when "matched" then scope.where("payment_id IS NOT NULL OR account_entry_id IS NOT NULL")
        when "ignored" then scope.where.not(ignored_at: nil).where(payment_id: nil, account_entry_id: nil)
        else raise ApplicationError.new(:invalid_state, "Estado desconhecido: #{state}.", status: :bad_request)
        end
      end
    end
  end
end
