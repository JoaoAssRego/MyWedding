module Api
  module V1
    # Presigned upload in three steps:
    #
    #   1. POST /attachments            -> the row (pending) and a URL to PUT to
    #   2. the browser PUTs the bytes straight to storage
    #   3. POST /attachments/:id/complete -> the API checks the object is there,
    #      with the declared size, and marks the row as uploaded
    #
    # The file never passes through the API, and a row is only trusted after
    # step 3.
    class AttachmentsController < BaseController
      def index
        attachments = Attachment.uploaded.order(:id)
        attachments = attachments.where(contract_id: params[:contract_id]) if params[:contract_id].present?
        attachments = attachments.where(payment_id: params[:payment_id]) if params[:payment_id].present?
        render_data(attachments.limit(MAX_PER_PAGE).map { |attachment| Serialize.attachment(attachment) })
      end

      def create
        attachment = Attachment.create!(
          params.permit(:contract_id, :payment_id, :filename, :content_type, :byte_size)
            .merge(uploaded_by: Current.user)
        )
        upload = Storage.presigned_upload(
          key: attachment.storage_key, content_type: attachment.content_type, byte_size: attachment.byte_size
        )
        render_data(Serialize.attachment(attachment).merge(upload: upload), status: :created)
      end

      def complete
        attachment = Attachment.find(params[:id])
        stored_size = Storage.size_of(attachment.storage_key)
        if stored_size != attachment.byte_size
          raise ApplicationError.new(:upload_missing, "O arquivo não chegou ao armazenamento. Tente enviar de novo.",
            status: :conflict)
        end

        attachment.update!(status: "uploaded")
        render_data(Serialize.attachment(attachment))
      end

      def download
        attachment = Attachment.uploaded.find(params[:id])
        url = Storage.presigned_download_url(
          key: attachment.storage_key, filename: attachment.filename, content_type: attachment.content_type
        )
        render_data({ url: url, expires_in: Storage::DOWNLOAD_EXPIRES_IN.to_i })
      end

      def destroy
        attachment = Attachment.find(params[:id])
        attachment.destroy!
        Storage.delete(attachment.storage_key)
        head :no_content
      end

      rescue_from Storage::Error do |error|
        Rails.logger.error("Storage: #{error.message}")
        render_error(:storage_unavailable, "O armazenamento de arquivos está indisponível.",
          status: :service_unavailable)
      end
    end
  end
end
