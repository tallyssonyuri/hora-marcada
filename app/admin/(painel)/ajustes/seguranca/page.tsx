import BackLink from "@/components/BackLink";
import { requireAdmin } from "@/lib/supabase-server";
import Security from "./Security";

export default async function Page() {
  const { db } = await requireAdmin();
  const { data } = await db.auth.mfa.listFactors();
  return (
    <div className="max-w-xl">
      <BackLink href="/admin/ajustes" label="Ajustes" />
      <h1>Segurança</h1>
      <Security factorId={data?.totp[0]?.id} />
    </div>
  );
}
