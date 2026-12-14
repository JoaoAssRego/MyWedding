# An expected failure with a message a person can read. Controllers turn it
# into a JSON error with the given HTTP status.
class ApplicationError < StandardError
  attr_reader :code, :status, :fields

  def initialize(code, message, status: :unprocessable_content, fields: {})
    super(message)
    @code = code.to_s
    @status = status
    @fields = fields
  end
end
