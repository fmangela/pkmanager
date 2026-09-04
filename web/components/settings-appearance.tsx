"use client";

// [P4] 外观主题切换（亮色/深色）：偏好写设备级设置 ui.theme + cookie，刷新后由根布局服务端读取渲染 html.dark
import { useState } from "react";
import { useRouter } from "next/navigation";
import { setSettingAction } from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const THEME_KEY = "ui.theme";

export function SettingsAppearance({ initial = "light" }: { initial?: string }) {
  const router = useRouter();
  const [theme, setTheme] = useState(initial === "dark" ? "dark" : "light");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async (value: "light" | "dark") => {
    if (value === theme) return;
    setSaving(true);
    setError(null);
    setTheme(value); // 乐观更新
    document.documentElement.classList.toggle("dark", value === "dark");
    document.documentElement.style.colorScheme = value;
    document.cookie = `${THEME_KEY}=${value}; path=/; max-age=31536000; samesite=lax`;
    try {
      const res = await setSettingAction({ key: THEME_KEY, value });
      if (res && !(res as { success?: boolean }).success) {
        setError((res as { error?: string }).error ?? "保存失败");
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant={theme === "light" ? "default" : "outline"}
          disabled={saving}
          onClick={() => void apply("light")}
          aria-pressed={theme === "light"}
        >
          <Sun className="size-4" />
          亮色
        </Button>
        <Button
          type="button"
          variant={theme === "dark" ? "default" : "outline"}
          disabled={saving}
          onClick={() => void apply("dark")}
          aria-pressed={theme === "dark"}
        >
          <Moon className="size-4" />
          深色
        </Button>
        <span className={cn("ml-2 text-xs", saving ? "text-muted-foreground" : "text-transparent")}>
          {saving ? "保存中…" : "·"}
        </span>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <p className="text-sm text-muted-foreground">
        当前：{theme === "dark" ? "深色（Pokémon 之夜）" : "亮色（Poké Ball 主题）"} · 偏好按设备保存，下次访问自动生效。
      </p>
    </div>
  );
}
