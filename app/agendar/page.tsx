import { publicData } from "@/lib/supabase-server";
import Booking from "./Booking";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { profile, services } = await publicData();
  return <Booking profile={profile} services={services} />;
}
