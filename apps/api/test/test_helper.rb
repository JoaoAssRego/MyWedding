ENV["RAILS_ENV"] ||= "test"
require_relative "../config/environment"
require "rails/test_help"
require_relative "support/builders"
require_relative "support/api_helpers"

module ActiveSupport
  class TestCase
    # Run tests in parallel with specified workers
    parallelize(workers: :number_of_processors)

    include Builders

    # No test touches real object storage.
    setup { Storage.adapter = Storage::MemoryAdapter.new }
    teardown { Current.reset }
  end
end

module ActionDispatch
  class IntegrationTest
    include ApiHelpers
  end
end
