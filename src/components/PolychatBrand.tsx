import Image from "next/image";
import Link from "next/link";

type BrandProps = {
  href: string;
  label: string;
  className?: string;
  full?: boolean;
};

/** The full artwork is kept intact; the symbol is cropped from that same image. */
export function PolychatBrand({ href, label, className, full = false }: BrandProps) {
  return (
    <Link href={href} aria-label={label} className={className}>
      <Image
        src={full ? "/assets/brand/polychat-logo.png" : "/assets/brand/polychat-symbol.png"}
        alt={full ? "Polychat" : ""}
        width={full ? 1254 : 192}
        height={full ? 1254 : 192}
        className={full ? "brand-logo" : "brand-symbol"}
        sizes={full ? "148px" : "(max-width: 600px) 38px, 44px"}
        loading={full ? "eager" : undefined}
        fetchPriority={full ? "high" : undefined}
      />
      {!full ? <span>Polychat</span> : null}
    </Link>
  );
}
