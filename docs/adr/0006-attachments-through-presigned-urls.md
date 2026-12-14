# 6. Attachments go straight to object storage through presigned URLs

- **Status:** accepted
- **Date:** 2026-12-12

## Context

Contracts and receipts are PDFs and photos of up to a few megabytes. Sending them through the
API would occupy a Puma thread for the whole upload and put file handling in the application.

## Decision

- Files live in an **S3-compatible bucket**: MinIO in development, Cloudflare R2 (or S3) in
  production. The application talks to it through a small `Storage` interface with two
  adapters: `S3Adapter` and an in-memory one for tests.
- **Upload in three steps.** The API creates a `pending` row and signs a `PUT` URL; the browser
  sends the bytes to the storage; the API then checks that the object exists with the declared
  size and only then marks the row `uploaded`. Pending rows are never listed.
- The signature covers **Content-Type and Content-Length**: the URL cannot be used to store a
  different kind of file or a larger one. Allowed types and the size limit are validated on
  the row before signing.
- **Downloads** use a signed `GET` URL that lasts a few minutes, requested on click and never
  stored. Object keys are random and scoped by wedding.

## Consequences

- The bucket needs a CORS rule allowing `PUT` and `GET` from the web origin. MinIO allows it by
  default; R2 and S3 must be configured.
- Two endpoints are involved in development (`S3_ENDPOINT` for the API inside the Compose
  network, `S3_PUBLIC_ENDPOINT` for the browser).
- MinIO stopped publishing its own images in 2025. Development uses the build maintained by
  Chainguard, which offers only the `latest` tag for free. That is acceptable for a
  development dependency and would not be for production.
- An upload abandoned after step one leaves a `pending` row and possibly no object. They are
  invisible to users; a cleanup job is a possible follow-up.
