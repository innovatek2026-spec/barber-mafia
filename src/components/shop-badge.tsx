import type { CSSProperties } from "react";

/** The round badge next to the shop name: its logo, or its initials on the accent colour when it has none. */
export function ShopBadge({ logo, initials, name, size, className = "" }: { logo: string; initials: string; name: string; size?: number; className?: string }) {
  const style = size ? ({ "--badge": `${size}px` } as CSSProperties) : undefined;
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <span className={`shop-badge ${className}`} style={style}><img src={logo} alt={`Logo de ${name}`} width={96} height={96} decoding="async" /></span>
  ) : (
    <span className={`shop-badge is-initials ${className}`} style={style} aria-hidden="true">{initials}</span>
  );
}
