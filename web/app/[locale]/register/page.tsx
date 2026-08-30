// [P4] 注册页（用户名 + 邮箱 + 密码；认证模块）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { registerAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function RegisterPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");

  return (
    <div id="main-content" className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">{t("registerTitle")}</CardTitle>
          <CardDescription>创建账号以管理存档</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm
            mode="register"
            action={registerAction}
            fields={[
              { name: "username", label: "用户名", autoComplete: "username", placeholder: "字母/数字/下划线，≥3 位" },
              { name: "email", label: "邮箱", type: "email", autoComplete: "email" },
              { name: "password", label: "密码", type: "password", autoComplete: "new-password", placeholder: "≥8 位" },
            ]}
            submitLabel={t("registerTitle")}
          >
            <p className="pt-2 text-center text-xs text-muted-foreground">
              已有账号？{" "}
              <Link href="/login" className="text-primary hover:underline">
                登录
              </Link>
            </p>
          </AuthForm>
        </CardContent>
      </Card>
    </div>
  );
}
