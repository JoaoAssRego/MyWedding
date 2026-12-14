# frozen_string_literal: true

module Statements
  # The file could not be read as a statement. The message is shown to the
  # person who uploaded it.
  class ParseError < StandardError; end
end
