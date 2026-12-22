"use client";
import { CalendarDays, ChartColumn, Settings, Sparkles, Sun, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [["/admin", "Hoje", Sun], ["/admin/agenda", "Agenda", CalendarDays], ["/admin/resumo", "Resumo", ChartColumn], ["/admin/clientes", "Clientes", Users], ["/admin/servicos", "Serviços", Sparkles], ["/admin/ajustes", "Ajustes", Settings]] as const;

export default function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Painel" className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-linha bg-white pb-[env(safe-area-inset-bottom)] md:static md:flex-col md:justify-start md:gap-1 md:border-0 md:bg-transparent">
      {NAV.map(([href, label, Icon]) => {
        const on = href === "/admin" ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined}
            className={`flex min-h-15 flex-1 flex-col items-center justify-center gap-1 text-xs transition md:min-h-11 md:flex-none md:flex-row md:justify-start md:gap-3 md:rounded-xl md:px-3 md:text-sm ${on ? "font-medium text-tinta md:bg-creme" : "text-taupe hover:text-tinta"}`}>
            <Icon className="size-5 md:size-4" strokeWidth={on ? 2.2 : 1.7} aria-hidden />{label}
          </Link>
        );
      })}
    </nav>
  );
}
