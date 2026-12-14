# Per-request state. Reset automatically between requests and jobs.
class Current < ActiveSupport::CurrentAttributes
  attribute :user, :session, :wedding, :membership, :request_id
end
