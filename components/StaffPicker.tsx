import type { TeamMember } from "@/lib/types";

/** Escolha da profissional. `anyLabel` acrescenta a opção de não escolher. */
export default function StaffPicker({ team, value, anyLabel, onChange }: {
  team: TeamMember[]; value: string; anyLabel?: string; onChange: (id: string) => void;
}) {
  const options = [...(anyLabel ? [{ id: "", name: anyLabel, photo_url: "" }] : []), ...team];
  return (
    <fieldset className="mt-4">
      <legend className="label">Com quem?</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((m) => (
          <button key={m.id} type="button" aria-pressed={m.id === value} onClick={() => onChange(m.id)}
            className={`flex min-h-12 items-center gap-2 rounded-full border py-1 pr-4 text-sm transition ${m.photo_url ? "pl-1" : "pl-4"} ${m.id === value ? "border-tinta bg-tinta font-medium text-white" : "border-areia bg-white hover:border-tinta"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {m.photo_url && <img src={m.photo_url} alt="" className="size-10 rounded-full object-cover" />}
            {m.name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
