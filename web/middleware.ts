import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  // 跳过 API 路由、静态资源与 _next 内部路径（/api 由 Server Actions/Route Handlers 承载）
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
