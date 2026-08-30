"use client";

// [P4] 应用侧边栏导航（受保护区域共用；shadcn button + lucide + next-intl Link）
import { LayoutDashboard, Database, MonitorSmartphone, Save, Settings, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", key: "dashboard.title", icon: LayoutDashboard },
  { href: "/saves", key: "saves.title", icon: Save },
  { href: "/bank", key: "bank.title", icon: Database },
  { href: "/devices", key: "devices.title", icon: MonitorSmartphone },
  { href: "/settings", key: "settings.saveSettings", icon: Settings },
] as const;

export function AppSidebar() {
  const t = useTranslations("pages");
  const pathname = usePathname();

  return (
    <aside className="w-60 shrink-0 border-r bg-sidebar flex flex-col">
      <div className="px-5 py-4 text-lg font-semibold tracking-tight border-b">PkManager</div>
      <nav className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map(({ href, key, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <Icon className="size-4" />
              {t(key)}
            </Link>
          );
        })}
      </nav>
      <div className="p-3 border-t">
        <span className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground">
          <LogOut className="size-4" />
          {t("loginTitle")}
        </span>
      </div>
    </aside>
  );
}
