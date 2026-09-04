import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md space-y-4 rounded-md border bg-card p-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">页面不存在</h1>
        <p className="text-sm text-muted-foreground">你访问的内容已移动或被删除。</p>
        <Button asChild>
          {/* [P0] 修复：root not-found 位于 [locale] NextIntlProvider 之外，next-intl Link(useLocale) 会抛
              "No intl context found" → 404 页 hydration 崩溃（CR-2）；改用 next/link（无 intl 依赖），
              locale 前缀由 middleware 决定 */}
          <Link href="/">返回首页</Link>
        </Button>
      </div>
    </div>
  );
}
