import type { Vendor } from "@/lib/types";

/** Who to talk to, with the phone and the e-mail one tap away. Nothing when there is no contact. */
export function VendorContact({ vendor }: { vendor: Vendor }) {
  const parts = [
    vendor.contact_name && <span key="name">{vendor.contact_name}</span>,
    vendor.phone && (
      <a key="phone" href={`tel:${vendor.phone.replace(/[^\d+]/g, "")}`} className="whitespace-nowrap hover:text-accent hover:underline">
        {vendor.phone}
      </a>
    ),
    vendor.email && (
      <a key="email" href={`mailto:${vendor.email}`} className="break-all hover:text-accent hover:underline">
        {vendor.email}
      </a>
    ),
    vendor.document && <span key="document">{vendor.document}</span>,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-soft">{parts}</p>;
}
