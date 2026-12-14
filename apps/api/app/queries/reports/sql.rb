module Reports
  # Hand-written SQL for the reports. Each query names the wedding explicitly
  # (layer 2) even though row level security would filter it anyway (layer 3).
  module Sql
    def self.rows(sql, binds)
      ApplicationRecord.connection.select_all(ApplicationRecord.sanitize_sql_array([ sql, binds ])).to_a
    end
  end
end
