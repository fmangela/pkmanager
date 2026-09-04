// [P4] 存档列表页（真实数据流：Server Component 直查 Prisma + 上传表单 + 行操作）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { listSaves } from "@/app/actions/saves";
import { SaveUploadForm } from "@/components/save-upload-form";
import { SaveRowActions } from "@/components/save-row-actions";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";

export default async function SavesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const saves = await listSaves();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t("saves.title")}</h1>
        <SaveUploadForm />
      </div>

      {saves.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">{t("saves.emptyState")}</CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("saves.column.filename")}</TableHead>
                  <TableHead>{t("saves.column.game")}</TableHead>
                  <TableHead>{t("saves.column.trainer")}</TableHead>
                  <TableHead>{t("saves.column.pokemon")}</TableHead>
                  <TableHead>{t("saves.column.status")}</TableHead>
                  <TableHead>{t("saves.column.updatedAt")}</TableHead>
                  <TableHead className="text-right">{t("saves.column.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {saves.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">
                      <Link href={`/saves/${s.id}`} className="text-primary hover:underline">
                        {s.filename}
                      </Link>
                    </TableCell>
                    <TableCell>
                      Gen{s.generation}
                      {s.gameVersion != null ? ` / v${s.gameVersion}` : ""}
                    </TableCell>
                    <TableCell>{s.trainerName ?? "—"}</TableCell>
                    <TableCell>{s.pokemonCount}</TableCell>
                    <TableCell>
                      {s.isModified ? t("saves.status.modified") : t("saves.status.original")}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {s.updatedAt.toLocaleDateString(locale)}
                    </TableCell>
                    <TableCell className="text-right">
                      <SaveRowActions id={s.id} filename={s.filename} generation={s.generation} gameVersion={s.gameVersion} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
