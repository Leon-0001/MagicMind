#!/usr/bin/env bash
# scripts/push.sh — 一键提交并推送更新
#
# 用法：bash scripts/push.sh "更新说明"
#
# 功能：
#   1. git add -A
#   2. git commit -m "更新说明"
#   3. git push
#
# 如果不传更新说明，会自动生成一个基于改动文件的摘要。

set -e

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

GREEN='\03b[32m'
YELLOW='\03b[33m'
RED='\03b[31m'
RESET='\03b[0m'

# ── 检查是否在 git 仓库中 ──
if ! git rev-parse --is-inside-work-tree &>/dev/null; then
  echo -e "${RED}错误：当前目录不是 git 仓库${RESET}"
  exit 1
fi

# ── 检查是否有 remote ──
if ! git remote get-url origin &>/dev/null; then
  echo -e "${RED}错误：未配置远程仓库${RESET}"
  echo -e "先运行：bash scripts/setup-github.sh <你的GitHub用户名>"
  exit 1
fi

# ── 检查是否有改动 ──
if git diff --quiet HEAD 2>/dev/null && git diff --cached --quiet 2>/dev/null; then
  if [ -z "$(git status --porcelain)" ]; then
    echo -e "${YELLOW}没有改动，无需推送${RESET}"
    exit 0
  fi
fi

# ── 获取更新说明 ──
MSG="$1"
if [ -z "$MSG" ]; then
  # 自动生成摘要
  CHANGED=$(git status --porcelain | wc -l | tr -d ' ')
  FILES=$(git status --porcelain | head -5 | awk '{print $2}' | tr '\n' ', ' | sed 's/,$//')
  MSG="update: ${CHANGED} files changed (${FILES}...)"
  echo -e "${YELLOW}自动生成提交信息：${MSG}${RESET}"
fi

# ── 提交并推送 ──
echo -e "${GREEN}添加文件...${RESET}"
git add -A

echo -e "${GREEN}提交...${RESET}"
git commit -m "$MSG"

echo -e "${GREEN}推送...${RESET}"
git push

echo ""
echo -e "${GREEN}✓ 已推送到 GitHub${RESET}"
REMOTE_URL=$(git remote get-url origin | sed 's/\.git$//')
echo -e "查看：${REMOTE_URL}"
