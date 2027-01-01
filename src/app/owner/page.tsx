import type { Metadata } from "next";
import OwnerPage from "@/components/OwnerPage";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: `Owner — ${BRAND.name}`, robots: { index: false, follow: false } };

export default function Page() {
  return <OwnerPage />;
}
