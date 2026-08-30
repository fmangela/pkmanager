"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Error({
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
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md space-y-4 rounded-md border bg-card p-6">
        <div className="flex items-center gap-2 text-destructive">
          <AlertCircle className="size-5" />
          <h2 className="text-lg font-semibold">页面出错</h2>
        </div>
        <p className="text-sm text-muted-foreground">请重试或刷新页面。</p>
        <Button onClick={reset} variant="outline">
          <RotateCcw className="size-4" />
          重试
        </Button>
      </div>
    </div>
  );
}
