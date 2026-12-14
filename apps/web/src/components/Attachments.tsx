import { Download, FileText, Paperclip, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatBytes } from "@/lib/labels";
import type { Attachment, AttachmentUpload } from "@/lib/types";
import { Button } from "./ui/button";
import { ConfirmDialog } from "./ui/dialog";
import { Spinner } from "./ui/layout";

// The same limits the API enforces (Attachment::CONTENT_TYPES / MAX_BYTES);
// checking here only saves a round trip.
const ACCEPTED = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Sends a file in the three steps of a presigned upload: the API creates the
 * row and signs a URL, the browser PUTs the bytes straight to the storage,
 * and the API confirms the object arrived before trusting the row.
 */
async function uploadFile(file: File, owner: { contract_id?: number; payment_id?: number }): Promise<Attachment> {
  if (!ACCEPTED.includes(file.type)) throw new ApiError(0, "unsupported_type", "Enviem um PDF ou uma imagem (JPG, PNG, WebP ou HEIC).");
  if (file.size > MAX_BYTES) throw new ApiError(0, "too_large", "O arquivo passa de 25 MB.");

  const created = await api.post<AttachmentUpload>("/attachments", {
    ...owner,
    filename: file.name,
    content_type: file.type,
    byte_size: file.size,
  });
  const response = await fetch(created.upload.url, { method: created.upload.method, headers: created.upload.headers, body: file }).catch(() => null);
  if (!response?.ok) {
    // The pending row is useless without its object.
    await api.delete(`/attachments/${created.id}`).catch(() => undefined);
    throw new ApiError(0, "upload_failed", "Não foi possível enviar o arquivo ao armazenamento. Tentem de novo.");
  }
  return api.post<Attachment>(`/attachments/${created.id}/complete`);
}

/** The files of a contract or of a payment: list, send, open, delete. */
export function Attachments({ contractId, paymentId }: { contractId?: number; paymentId?: number }) {
  const owner = contractId ? { contract_id: contractId } : { payment_id: paymentId };
  const list = useApiQuery<Attachment[]>(["attachments"], "/attachments", owner);
  const input = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);

  const upload = useApiMutation((file: File) => uploadFile(file, owner), { success: "Arquivo anexado." });
  const open = useApiMutation((attachment: Attachment) => api.get<{ url: string }>(`/attachments/${attachment.id}/download`), {
    // The link is signed and lasts a few minutes: it is requested on click, never stored.
    onSuccess: ({ url }) => window.open(url, "_blank", "noopener"),
  });
  const remove = useApiMutation((attachment: Attachment) => api.delete(`/attachments/${attachment.id}`), {
    success: "Anexo excluído.",
    onSuccess: () => setDeleting(null),
  });

  return (
    <div>
      {list.data && list.data.length > 0 && (
        <ul className="mb-3 divide-y divide-line rounded-lg border border-line">
          {list.data.map((attachment) => (
            <li key={attachment.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <FileText className="size-4 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{attachment.filename}</p>
                <p className="text-xs text-muted">
                  {formatBytes(attachment.byte_size)} · {formatDateTime(attachment.created_at)}
                </p>
              </div>
              <Button variant="ghost" size="icon" aria-label={`Abrir ${attachment.filename}`} disabled={open.isPending} onClick={() => open.mutate(attachment)}>
                <Download />
              </Button>
              <Button variant="ghost" size="icon" aria-label={`Excluir ${attachment.filename}`} onClick={() => setDeleting(attachment)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {list.data?.length === 0 && <p className="mb-3 text-sm text-ink-soft">Nenhum arquivo anexado.</p>}

      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        accept={ACCEPTED.join(",")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload.mutate(file);
          event.target.value = "";
        }}
      />
      <Button variant="secondary" size="sm" disabled={upload.isPending} onClick={() => input.current?.click()}>
        {upload.isPending ? <Spinner className="size-4" /> : <Paperclip />}
        {upload.isPending ? "Enviando…" : "Anexar arquivo"}
      </Button>
      <span className="ml-3 text-xs text-muted">PDF ou imagem, até 25 MB.</span>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Excluir este anexo?"
        description={`"${deleting?.filename ?? ""}" é apagado do armazenamento e não pode ser recuperado.`}
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  );
}
