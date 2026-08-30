// [P4] 登录页（凭据登录：用户名/邮箱 + 密码；认证模块）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { loginAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");

  return (
    <div id="main-content" className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">{t("loginTitle")}</CardTitle>
          <CardDescription>登录 PkManager 管理你的存档</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm
            mode="login"
            action={loginAction}
            fields={[
              { name: "identifier", label: "用户名 / 邮箱", autoComplete: "username", placeholder: "用户名或邮箱" },
              { name: "password", label: "密码", type: "password", autoComplete: "current-password" },
            ]}
            submitLabel={t("loginTitle")}
          >
            <p className="pt-2 text-center text-xs text-muted-foreground">
              还没有账号？{" "}
              <Link href="/register" className="text-primary hover:underline">
                注册
              </Link>
            </p>
          </AuthForm>
        </CardContent>
      </Card>
    </div>
  );
}
