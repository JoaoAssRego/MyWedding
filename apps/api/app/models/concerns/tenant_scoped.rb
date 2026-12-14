# Layer 2 of tenant isolation: the model filters by the current wedding in
# every query and stamps it on every new row. Row level security (layer 3)
# would hide other weddings anyway; this layer makes the intent explicit in
# the SQL and keeps working if the app is ever pointed at a database role
# that bypasses RLS by mistake.
module TenantScoped
  extend ActiveSupport::Concern

  included do
    belongs_to :wedding

    default_scope { Current.wedding ? where(wedding_id: Current.wedding.id) : all }
  end
end
