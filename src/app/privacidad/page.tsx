import { permanentRedirect } from "next/navigation";

// The old short address of the privacy policy; the full legal pages live at /politica-de-privacidad and siblings.
export default function OldPrivacy() {
  permanentRedirect("/politica-de-privacidad");
}
