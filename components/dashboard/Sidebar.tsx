import Link from "next/link";
import SidebarContent, { Wordmark } from "./SidebarContent";

export default function Sidebar() {
  return (
    <aside className="hidden w-[200px] shrink-0 flex-col border-r border-rule bg-paper lg:flex">
      <Link href="/" className="px-[30px] pb-8 pt-6">
        <Wordmark />
      </Link>
      <SidebarContent />
    </aside>
  );
}
