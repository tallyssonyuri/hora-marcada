"use client";
import { supabaseBrowser } from "@/lib/supabase-browser";

export default function GoogleButton() {
  return (
    <button className="btn" onClick={() => supabaseBrowser().auth.signInWithOAuth({
      provider: "google", options: { redirectTo: `${location.origin}/auth/callback` },
    })}>Entrar com Google</button>
  );
}
