import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  // pkmanager 支持的全部 10 种显示语言（与 client/src/i18n/locales 一致）
  locales: ["zh-Hans", "zh-Hant", "en", "ja", "fr", "it", "de", "es", "es-419", "ko"],
  defaultLocale: "zh-Hans",
  localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];
