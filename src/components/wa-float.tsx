"use client";

import { useEffect, useRef, useState } from "react";
import { waMeLink } from "@/lib/phone";
import { WhatsAppIcon } from "./whatsapp-icon";

/** What the floating button must never sit on: the text of each service row (name, description, price, duration). */
const AVOID = ".mf-service-price, .mf-service-text";
/** Margin around the button: wider above and below so it tucks before a row reaches it while scrolling. */
const GAP_X = 6, GAP_Y = 28;

/**
 * Floating WhatsApp button. While its normal spot would cover a service's text or price, it tucks to the
 * screen edge (only a sliver stays visible and tappable), and comes back as soon as that spot is clear.
 */
export function FloatingWhatsApp({ phone, message, className = "" }: { phone: string; message: string; className?: string }) {
  const href = waMeLink(phone, message);
  const ref = useRef<HTMLAnchorElement>(null);
  const [tucked, setTucked] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      // Home spot of the button, ignoring the tuck transform (offset* skip transforms).
      const l = el.offsetLeft - GAP_X, t = el.offsetTop - GAP_Y, r = el.offsetLeft + el.offsetWidth + GAP_X, b = el.offsetTop + el.offsetHeight + GAP_Y;
      let hit = false;
      for (const n of document.querySelectorAll(AVOID)) {
        const x = n.getBoundingClientRect();
        if (x.width && x.height && x.left < r && x.right > l && x.top < b && x.bottom > t) { hit = true; break; }
      }
      setTucked((v) => (v === hit ? v : hit));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Rows open, close and change between booking steps without a scroll.
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    const timer = window.setInterval(schedule, 500);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mo.disconnect();
      window.clearInterval(timer);
    };
  }, [href, className]);

  if (!href) return null;
  return (
    <a ref={ref} className={`wa-float ${className} ${tucked ? "tucked" : ""}`} href={href} target="_blank" rel="noopener noreferrer" aria-label="Escríbenos por WhatsApp">
      <WhatsAppIcon size={30} />
    </a>
  );
}
