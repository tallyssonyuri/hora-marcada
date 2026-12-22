"use client";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { returnTo } from "@/lib/return-to";

export default function GoogleButton({ back }: { back?: string }) {
  return (
    <button type="button" className="btn-2 w-full" onClick={() => {
      returnTo(back ?? location.pathname);
      supabaseBrowser().auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/auth/callback` } });
    }}>Entrar com Google</button>
  );
}
