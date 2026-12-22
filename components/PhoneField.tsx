"use client";
import { useEffect, useRef, useState } from "react";
import { maskPhone } from "@/lib/format";

/** WhatsApp com DDD: letras e símbolos não entram. */
export default function PhoneField({ name, value, defaultValue = "", required, onChange }: {
  name?: string; value?: string; defaultValue?: string; required?: boolean; onChange?: (phone: string) => void;
}) {
  const [own, setOwn] = useState(() => maskPhone(defaultValue));
  const input = useRef<HTMLInputElement>(null);
  const text = value === undefined ? own : maskPhone(value);
  useEffect(() => {
    input.current?.setCustomValidity(text && text.replace(/\D/g, "").length < 10 ? "Informe o DDD e o número." : "");
  }, [text]);
  return (
    <input ref={input} className="field" type="tel" inputMode="numeric" autoComplete="tel-national"
      name={name} required={required} value={text} onChange={(e) => { const next = maskPhone(e.target.value); setOwn(next); onChange?.(next); }} />
  );
}
