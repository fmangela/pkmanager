// [P4] 银行页面（真实数据：列表 + 批量操作；提取/移入在存档编辑器内集成）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { listBank } from "@/app/actions/bank";
import { BankTable } from "@/components/bank-table";
import { Card, CardContent } from "@/components/ui/card";

export default async function BankPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const { rows, total } = await listBank({ limit: 200 });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{t("bank.title")}</h1>
        <span className="text-sm text-muted-foreground">
          {t("bank.totalCount", { count: total }) ?? `${total} 只`}
        </span>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {t("bank.emptyState")}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <BankTable rows={rows} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
