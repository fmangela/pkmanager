"use client";

// [P4] 存档上传表单（useActionState + 文件输入；form action 完成后 App Router 自动刷新当前路由）
import { useActionState, useRef } from "react";
import { uploadSaveAction } from "@/app/actions/saves";
import type { ActionResult } from "@/app/actions/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertCircle, Upload } from "lucide-react";

export function SaveUploadForm() {
  const [state, formAction, pending] = useActionState<ActionResult<unknown>, FormData>(uploadSaveAction, {
    success: false,
    error: "",
  } as ActionResult<unknown>);
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <form action={formAction} className="flex items-center gap-2">
      <Input
        ref={fileRef}
        type="file"
        accept=".sav,.dsv,.gba,.nds,.3ds"
        className="max-w-64"
        name="file"
        required
        onChange={() => {
          // 选择新文件后允许再次提交
        }}
      />
      <Button type="submit" disabled={pending}>
        <Upload className="size-4" />
        {pending ? "上传中..." : "上传"}
      </Button>
      {state.success === false && state.error && (
        <span className="flex items-center gap-1 text-sm text-destructive">
          <AlertCircle className="size-4" />
          {state.error}
        </span>
      )}
    </form>
  );
}
