import Image from "next/image";

/**
 * The wordmark carries the name, so it replaces the text brand on light
 * surfaces; the mark is the compact version used on phones and in dark bars.
 */
export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={className ? `brand-logo ${className}` : "brand-logo"}>
      <Image
        src="/brand/kredoo-wordmark.png"
        alt="KREDOO"
        width={502}
        height={179}
        className="brand-wordmark"
        priority
      />
      <Image
        src="/brand/kredoo-mark.png"
        alt="KREDOO"
        width={88}
        height={137}
        className="brand-wordmark-mark"
        priority
      />
    </span>
  );
}

/** Dark bars get a light chip so the wordmark keeps its contrast. */
export function BrandChip() {
  return (
    <span className="brand-chip">
      <BrandWordmark />
    </span>
  );
}
