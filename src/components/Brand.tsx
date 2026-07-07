/**
 * Syncore brand marks.
 *
 * `BrandMark` renders the official logomark (`public/syncore-logomark.png`).
 * `BrandWordmark` renders "syncore" in the brand gradient (used inline where the
 * square wordmark export would add too much padding). The full official wordmark
 * also lives at `public/syncore-wordmark.png` if you need it elsewhere.
 */
import Image from "next/image";

export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <Image
      src="/syncore-logomark.png"
      alt="Syncore"
      width={40}
      height={40}
      className={className}
    />
  );
}

export function BrandWordmark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`bg-gradient-to-r from-[#05DAC3] to-[#0076FE] bg-clip-text font-extrabold lowercase tracking-tight text-transparent ${className}`}
      style={{ fontFamily: "var(--font-manrope), system-ui, sans-serif" }}
    >
      syncore
    </span>
  );
}
