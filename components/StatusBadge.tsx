import { STATUS } from "@/lib/format";

const COLORS: Record<string, string> = {
  confirmed: "bg-creme text-tinta", pending: "border border-taupe bg-white text-taupe", completed: "bg-sucesso/10 text-sucesso", no_show: "bg-perigo/10 text-perigo", cancelled: "bg-tinta/5 text-taupe",
};
export default function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${COLORS[status]}`}>{STATUS[status]}</span>;
}
