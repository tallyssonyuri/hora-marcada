"use client";
import { useEffect, useRef, useState } from "react";
import { birthdayIso, brDate, maskDate } from "@/lib/format";

/**
 * Data no formato dd/mm/aaaa em qualquer aparelho (o campo de data do navegador segue o idioma dele).
 * Entrega AAAA-MM-DD em onChange e, com `name`, também no envio do formulário.
 */
export default function BirthdayField({ name, value, defaultValue = "", required, onChange }: {
  name?: string; value?: string; defaultValue?: string; required?: boolean; onChange?: (iso: string) => void;
}) {
  const start = value ?? defaultValue;
  const [text, setText] = useState(start ? brDate(start) : "");
  const input = useRef<HTMLInputElement>(null);
  const iso = birthdayIso(text);
  useEffect(() => { if (value) setText(brDate(value)); }, [value]);
  useEffect(() => { input.current?.setCustomValidity(text && !iso ? "Informe uma data válida: dia/mês/ano." : ""); }, [text, iso]);
  return (
    <>
      <input ref={input} className="field" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa" maxLength={10} required={required}
        value={text} aria-invalid={text.length === 10 && !iso} onChange={(e) => { const next = maskDate(e.target.value); setText(next); onChange?.(birthdayIso(next)); }} />
      {name && <input type="hidden" name={name} value={iso} />}
      {text.length === 10 && !iso && <span role="alert" className="erro mt-1.5 block">Confira a data: dia/mês/ano.</span>}
    </>
  );
}
