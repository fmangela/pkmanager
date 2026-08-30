import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

// next-intl 导航封装（localePrefix as-needed 下自动处理语言前缀）
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
