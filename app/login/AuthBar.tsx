import Image from "next/image";
import Link from "next/link";

// Logo bar for signed-out auth pages, which don't get the app header.
export default function AuthBar() {
  return (
    <div className="landing-bar">
      <Link href="/" aria-label="bracketball home">
        <Image src="/bracketball-logo-mark.png" alt="" width={280} height={80} priority />
      </Link>
    </div>
  );
}
