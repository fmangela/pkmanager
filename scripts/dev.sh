#!/usr/bin/env bash
# ================================================================
# pkmanager 新架构一键脚本（Next :3000 + PKHeX sidecar :5080 + PostgreSQL）
# 用法: ./scripts/dev.sh start|stop|status|logs|restart
# 默认 http；加 https 参数走 https（网页模拟器需安全上下文）
#   ./scripts/dev.sh start https
# ================================================================
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.nvm/versions/node/v24.15.0/bin:$HOME/.dotnet:$PATH"
WEB_LOG=/tmp/pknew-web.log
SC_LOG=/tmp/pknew-sidecar.log
WEB_PID_FILE=/tmp/pknew-web.pid
SC_PID_FILE=/tmp/pknew-sidecar.pid
LAN_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
[ -z "$LAN_IP" ] && LAN_IP=192.168.198.7

say() { printf '\033[1;32m[dev]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[dev]\033[0m %s\n' "$*"; }

web_up()   { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:3000/login" 2>/dev/null | grep -q 200; }
sc_up()    { curl -s "http://127.0.0.1:5080/health" 2>/dev/null | grep -q ok; }

start_db() {
  if pg_isready >/dev/null 2>&1; then return 0; fi
  warn "PostgreSQL 未运行，尝试启动…"
  sudo systemctl start postgresql@14-main 2>/dev/null && sleep 1 || {
    warn "请手动启动数据库： sudo systemctl start postgresql@14-main"; return 1; }
}

start_sidecar() {
  sc_up && { say "sidecar 已在运行（:5080）"; return 0; }
  cd "$ROOT/server/PkManager.Sidecar" || return 1
  if [ ! -f bin/Debug/net10.0/PkManager.Sidecar.dll ]; then
    say "首次运行，编译 sidecar…"
    dotnet build -c Debug >/dev/null 2>&1 || { warn "dotnet build 失败，见上方输出"; return 1; }
  fi
  say "启动 sidecar（:5080）…"
  setsid nohup dotnet bin/Debug/net10.0/PkManager.Sidecar.dll --urls http://127.0.0.1:5080 \
    > "$SC_LOG" 2>&1 < /dev/null &
  echo $! > "$SC_PID_FILE"
  for _ in $(seq 1 20); do sc_up && { say "sidecar 就绪"; return 0; }; sleep 1; done
  warn "sidecar 启动超时，看日志: tail -f $SC_LOG"; return 1
}

start_web() {
  web_up && { say "Web 已在运行（:3000）"; return 0; }
  cd "$ROOT/web" || return 1
  HTTPS_FLAG=""
  if [ "${1:-}" = "https" ]; then
    HTTPS_FLAG="--experimental-https --experimental-https-key $ROOT/certs/dev.key --experimental-https-cert $ROOT/certs/dev.crt"
    say "以 https 模式启动 Web…"
  else
    say "启动 Web（:3000，http）…"
  fi
  setsid nohup npm run dev -- $HTTPS_FLAG > "$WEB_LOG" 2>&1 < /dev/null &
  echo $! > "$WEB_PID_FILE"
  for _ in $(seq 1 60); do
    curl -s -o /dev/null "http://127.0.0.1:3000/login" && return 0
    sleep 1
  done
  warn "Web 启动超时（首次编译较慢），看日志: tail -f $WEB_LOG"; return 1
}

stop_all() {
  [ -f "$WEB_PID_FILE" ] && kill "$(cat "$WEB_PID_FILE")" 2>/dev/null
  pkill -f "next dev" 2>/dev/null
  [ -f "$SC_PID_FILE" ] && kill "$(cat "$SC_PID_FILE")" 2>/dev/null
  pkill -f "PkManager.Sidecar.dll" 2>/dev/null
  rm -f "$WEB_PID_FILE" "$SC_PID_FILE"
  say "已停止 web + sidecar（PostgreSQL 保持运行）"
}

status() {
  printf '\n── pkmanager 状态 ──\n'
  pg_isready >/dev/null 2>&1 && say "PostgreSQL   ✅" || warn "PostgreSQL   ❌ (sudo systemctl start postgresql@14-main)"
  sc_up && say "Sidecar:5080 ✅" || warn "Sidecar:5080 ❌"
  web_up && say "Web:3000    ✅  http://$LAN_IP:3000" || warn "Web:3000    ❌"
  [ -f "$WEB_LOG" ] && say "Web 日志:   tail -f $WEB_LOG"
  [ -f "$SC_LOG" ] && say "Sidecar日志: tail -f $SC_LOG"
  return 0
}

case "${1:-start}" in
  start)    start_db; start_sidecar; start_web "${2:-}"; status;;
  stop)     stop_all;;
  restart)  stop_all; sleep 1; start_db; start_sidecar; start_web "${2:-}"; status;;
  status)   status;;
  logs)     tail -f "$WEB_LOG" "$SC_LOG";;
  *)        echo "用法: ./scripts/dev.sh start|stop|status|logs|restart [https]"; exit 1;;
esac
