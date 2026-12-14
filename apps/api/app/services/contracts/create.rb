module Contracts
  # Creates a contract together with its installments. Runs inside the
  # request's transaction: if the schedule is invalid, the contract row is
  # rolled back with it.
  module Create
    def self.call(attributes:, schedule:)
      contract = Contract.new(attributes)
      contract.validate!
      entries = Schedule.entries_for(total_cents: contract.total_cents, schedule: schedule)

      ApplicationRecord.transaction(requires_new: true) do
        contract.save!
        Schedule.create_all!(contract, entries)
      end
      contract
    end
  end
end
