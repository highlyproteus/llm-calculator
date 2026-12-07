import { useEffect, useState } from "react";
import { hubAvatar } from "../hf.ts";

// A steady colour per name for its initial.
const hue = (name: string) => [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);

// Who made a model: whatmodel's logo for a benchmarked model, the publisher's Hugging Face avatar for a Hub repo,
// and the name's initial until that loads or when there is none.
export function Logo({ icon, author, name }: { icon?: string; author?: string; name: string }) {
  const [avatar, setAvatar] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  useEffect(() => {
    if (icon || !author) return;
    let live = true;
    hubAvatar(author).then((url) => { if (live) setAvatar(url); });
    return () => { live = false; };
  }, [icon, author]);

  const src = icon ? `/data/icons/${icon}.png` : author ? avatar : null;
  if (src && src !== broken) return <img className="maker" src={src} alt="" loading="lazy" onError={() => setBroken(src)} />;
  return <span className="maker initial" aria-hidden="true" style={{ background: `hsl(${hue(name.split(" · ")[0])} 52% 46%)` }}>{name.charAt(0).toUpperCase()}</span>;
}
