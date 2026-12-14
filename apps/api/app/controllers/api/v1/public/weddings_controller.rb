module Api
  module V1
    module Public
      # The guest area (/w/:slug on the web). No login: the wedding is found
      # by its public slug, and a guest is found by the invite code printed on
      # their invitation. This is the one place where the tenant does not come
      # from a session — it comes from the slug, and only for weddings that
      # switched the public page on.
      class WeddingsController < BaseController
        skip_before_action :authenticate!
        skip_around_action :within_tenant
        before_action :set_wedding

        rate_limit to: 30, within: 5.minutes, only: %i[guest rsvp], with: -> {
          render_error(:rate_limited, "Muitas tentativas. Tente de novo em alguns minutos.",
            status: :too_many_requests)
        }

        def show
          render_data(Serialize.public_wedding(@wedding))
        end

        # GET /public/weddings/:slug/guests/:code
        def guest
          Tenant.with(@wedding) { render_data(Serialize.public_guest(find_guest)) }
        end

        # POST /public/weddings/:slug/rsvp { code, status, confirmed_count, message }
        def rsvp
          status = params[:status].to_s
          unless %w[confirmed declined].include?(status)
            raise ApplicationError.new(:invalid_rsvp, "Responda com confirmado ou não poderei ir.")
          end

          Tenant.with(@wedding) do
            guest = find_guest
            guest.respond!(
              status: status,
              confirmed_count: params[:confirmed_count].presence && Integer(params[:confirmed_count], exception: false),
              message: params[:message].to_s.truncate(1000)
            )
            render_data(Serialize.public_guest(guest))
          end
        end

        private

        def set_wedding
          @wedding = Wedding.find_by(slug: params[:slug].to_s.downcase, public_enabled: true)
          render_error(:not_found, "Página não encontrada.", status: :not_found) unless @wedding
        end

        def find_guest
          Guest.find_by!(invite_code: (params[:code] || "").to_s.strip.upcase)
        end
      end
    end
  end
end
