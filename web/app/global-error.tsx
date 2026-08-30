"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="zh-Hans">
      <body className="min-h-screen bg-background text-foreground">
        <div className="flex min-h-screen items-center justify-center p-6">
          <div className="max-w-md space-y-4 rounded-md border bg-card p-6">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="size-5" />
              <h2 className="text-lg font-semibold">应用出错</h2>
            </div>
            <p className="text-sm text-muted-foreground">请重试或返回主页。</p>
            <Button onClick={reset} variant="outline">
              <RotateCcw className="size-4" />
              重试
            </Button>
          </div>
        </div>
      </body>
    </html>
  );
}
