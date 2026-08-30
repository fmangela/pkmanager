// [P4] 存档下载 Route Handler（B2：鉴权 + ownership；返回二进制流）
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/actions/guard";
import { getSaveFileWithBytes } from "@/lib/data/saves";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await requireUser();
    const { id } = await params;
    const row = await getSaveFileWithBytes(userId, id);
    if (!row) {
      return NextResponse.json({ error: "存档不存在" }, { status: 404 });
    }
    const bytes = Buffer.from(row.rawSaveData);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(row.filename)}"`,
        "Content-Length": String(bytes.length),
      },
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AuthError") {
      return NextResponse.json({ error: "未认证" }, { status: 401 });
    }
    return NextResponse.json({ error: "下载失败" }, { status: 500 });
  }
}
