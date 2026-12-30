module Api
  module V1
    class ReportsController < BaseController
      # GET /reports/budget — planned vs contracted vs paid, per category.
      def budget
        render_data(::Reports::Budget.call(wedding: Current.wedding))
      end

      # GET /reports/cash_flow — month by month until the wedding.
      def cash_flow
        render_data(Serialize.cash_flow(::Reports::CashFlow.call(wedding: Current.wedding)))
      end

      # GET /reports/monthly?month=2027-01 — the month's money by day: what was
      # paid in it and what is open and due in it. Without a month, the current one.
      def monthly
        month = parse_month_param(:month) || Date.current.beginning_of_month
        render_data(Serialize.monthly(::Reports::Monthly.call(wedding: Current.wedding, month: month)))
      end

      # GET /dashboard — the first screen in one request.
      def dashboard
        render_data(Serialize.dashboard(::Reports::Dashboard.call(wedding: Current.wedding)))
      end

      # GET /alerts — overdue installments and the ones about to be due.
      def alerts
        installments = ::Reports::Alerts.call(wedding: Current.wedding)
        render_data(installments.map { |installment| Serialize.installment(installment, with_contract: true) })
      end

      # GET /cdi — the rate the projection is using and where it came from.
      def cdi
        render_data(Serialize.cdi(::Reports::Cdi.call(wedding: Current.wedding)))
      end
    end
  end
end
