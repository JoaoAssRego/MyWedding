module Api
  module V1
    # Every endpoint of the API inherits from here. By default a request must
    # be authenticated and must have a wedding, and the whole action runs
    # inside Tenant.with: one transaction, with the tenant set for row level
    # security. Controllers that are public or tenant-less opt out explicitly,
    # so forgetting to think about it fails closed.
    class BaseController < ApplicationController
      include ActionController::Cookies

      SESSION_COOKIE = :mw_session
      DEFAULT_PER_PAGE = 50
      MAX_PER_PAGE = 200

      wrap_parameters false

      before_action :set_request_context
      before_action :verify_origin
      before_action :authenticate!
      around_action :within_tenant

      rescue_from ActiveRecord::StatementInvalid, with: :render_statement_invalid
      rescue_from ActiveRecord::RecordNotUnique, with: :render_conflict
      rescue_from ActiveRecord::InvalidForeignKey, with: :render_in_use
      rescue_from ActiveRecord::RecordNotDestroyed, with: :render_not_destroyed
      rescue_from ActiveRecord::RecordInvalid, with: :render_invalid
      rescue_from ActiveRecord::RecordNotFound, with: :render_not_found
      rescue_from ActionController::ParameterMissing, with: :render_bad_request
      rescue_from ActionDispatch::Http::Parameters::ParseError, with: :render_bad_request
      rescue_from ApplicationError, with: :render_application_error

      private

      # --- request context -------------------------------------------------

      def set_request_context
        Current.request_id = request.request_id
      end

      # The session cookie is SameSite=Lax, which already keeps it out of
      # cross-site POSTs. This is the second lock: a browser always sends
      # Origin on a state-changing request, and it must be ours.
      def verify_origin
        return if request.get? || request.head?

        origin = request.headers["Origin"]
        return if origin.blank? || origin == request.base_url || Rails.configuration.x.web_origins.include?(origin)

        render_error(:forbidden_origin, "Origem não permitida.", status: :forbidden)
      end

      # --- authentication and tenant ----------------------------------------

      def authenticate!
        resume_session
        render_error(:unauthenticated, "Faça login para continuar.", status: :unauthorized) unless Current.user
      end

      # Loads the session from the cookie. The wedding comes from the session
      # row and is confirmed against the memberships on every request: a
      # removed member loses access at once, not when the session expires.
      def resume_session
        session = Session.find_by_token(cookies.encrypted[SESSION_COOKIE])
        return unless session

        Current.session = session
        Current.user = session.user
        return unless session.wedding_id

        Current.membership = session.user.memberships.includes(:wedding).find_by(wedding_id: session.wedding_id)
      end

      def within_tenant(&)
        wedding = Current.membership&.wedding
        if wedding.nil?
          return render_error(:no_wedding, "Nenhum casamento selecionado.", status: :conflict)
        end

        Tenant.with(wedding, &)
      end

      def require_owner!
        return if Current.membership&.owner?

        render_error(:forbidden, "Apenas quem administra o casamento pode fazer isso.", status: :forbidden)
      end

      def start_session(user, wedding: nil)
        wedding ||= user.weddings.order("memberships.created_at").first
        session, token = Session.start!(
          user: user, wedding: wedding, user_agent: request.user_agent, ip_address: request.remote_ip
        )
        cookies.encrypted[SESSION_COOKIE] = {
          value: token, httponly: true, same_site: :lax, secure: request.ssl?, expires: session.expires_at
        }
        Current.session = session
        Current.user = user
        Current.membership = wedding && user.memberships.find_by(wedding: wedding)
        session
      end

      def end_session
        Current.session&.destroy
        cookies.delete(SESSION_COOKIE)
      end

      def session_payload
        user = Current.user
        {
          user: Serialize.user(user),
          wedding: Current.membership && Serialize.wedding(Current.membership.wedding),
          role: Current.membership&.role,
          memberships: user.memberships.includes(:wedding).order(:created_at).map do |membership|
            { wedding_id: membership.wedding_id, wedding_name: membership.wedding.name, role: membership.role }
          end
        }
      end

      # --- rendering ---------------------------------------------------------

      def render_data(data, status: :ok, meta: nil, **options)
        body = { data: data }
        body[:meta] = meta if meta
        render json: body, status: status, **options
      end

      def render_error(code, message, status:, fields: nil)
        error = { code: code.to_s, message: message }
        error[:fields] = fields if fields.present?
        render json: { error: error }, status: status
      end

      # Offset pagination for the lists that grow without bound.
      def paginate(scope)
        page = [ params[:page].to_i, 1 ].max
        per = params[:per].to_i
        per = DEFAULT_PER_PAGE unless per.between?(1, MAX_PER_PAGE)
        total = scope.except(:select, :order, :includes).count(:all)
        [ scope.limit(per).offset((page - 1) * per), { page: page, per: per, total: total } ]
      end

      def parse_date_param(name)
        value = params[name]
        return nil if value.blank?

        Date.iso8601(value.to_s)
      rescue Date::Error
        raise ApplicationError.new(:invalid_date, "Data inválida em #{name}. Use AAAA-MM-DD.", status: :bad_request)
      end

      # "2027-01" -> the first day of that month.
      def parse_month_param(name)
        value = params[name]
        return nil if value.blank?

        year, month = value.to_s.match(/\A(\d{4})-(\d{2})\z/)&.captures&.map(&:to_i)
        raise Date::Error, "invalid month" unless year && Date.valid_date?(year, month, 1)

        Date.new(year, month, 1)
      rescue Date::Error
        raise ApplicationError.new(:invalid_month, "Mês inválido em #{name}. Use AAAA-MM.", status: :bad_request)
      end

      # --- errors ------------------------------------------------------------

      def render_not_found
        render_error(:not_found, "Registro não encontrado.", status: :not_found)
      end

      def render_invalid(error)
        record = error.record
        render_error(:validation_failed, record.errors.full_messages.to_sentence,
          status: :unprocessable_content, fields: record.errors.to_hash)
      end

      def render_not_destroyed(error)
        message = error.record.errors.full_messages.to_sentence.presence ||
          "Este registro está em uso e não pode ser excluído."
        render_error(:in_use, message, status: :conflict)
      end

      def render_in_use
        render_error(:in_use, "Este registro está em uso e não pode ser excluído.", status: :conflict)
      end

      def render_conflict
        render_error(:conflict, "Já existe um registro igual.", status: :conflict)
      end

      def render_bad_request(error)
        render_error(:bad_request, "Requisição inválida: #{error.message}", status: :bad_request)
      end

      def render_application_error(error)
        render_error(error.code, error.message, status: error.status, fields: error.fields)
      end

      # A CHECK or a trigger refused what the validations let through. The
      # database had the last word; say so without leaking SQL.
      def render_statement_invalid(error)
        # Postgres 18 reports ON DELETE RESTRICT with its own code, which
        # ActiveRecord does not translate into InvalidForeignKey.
        return render_in_use if error.cause.is_a?(PG::RestrictViolation)
        raise error unless error.cause.is_a?(PG::CheckViolation) || error.cause.is_a?(PG::NotNullViolation)

        Rails.logger.warn("Constraint violation: #{error.message}")
        render_error(:constraint_violation, "Os dados não respeitam uma regra do sistema.",
          status: :unprocessable_content)
      end
    end
  end
end
