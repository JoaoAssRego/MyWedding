# Exposes a bigint cents column as a Money value object:
#
#   money :total            # total -> Money, read from total_cents
#
# The column stays an integer of cents in the database and in the JSON; the
# Money object is for arithmetic and formatting in Ruby.
module HasMoney
  extend ActiveSupport::Concern

  # R$ 100 million: far beyond any wedding, well inside bigint. Refuses typos
  # like an extra handful of zeros before they reach a report.
  MAX_CENTS = 10_000_000_000

  class_methods do
    def money(name, column: "#{name}_cents")
      define_method(name) do
        cents = self[column]
        cents && Money.from_cents(cents)
      end
    end
  end
end
