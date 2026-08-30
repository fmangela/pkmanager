import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md space-y-4 rounded-md border bg-card p-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">页面不存在</h1>
        <p className="text-sm text-muted-foreground">你访问的内容已移动或被删除。</p>
        <Button asChild>
          <Link href="/">返回首页</Link>
        </Button>
      </div>
    </div>
  );
}
