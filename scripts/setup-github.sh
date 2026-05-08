#!/usr/bin/env bash
# scripts/setup-github.sh — 首次配置 GitHub 远程仓库
#
# 用法：bash scripts/setup-github.sh <你的GitHub用户名>
#
# 前提：
#   1. 已在 GitHub 上创建了 MagicMind 仓库（https://github.com/new）
#   2. Git Credential Manager 已安装（Git for Windows 自带）

set -e

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

GREEN='\03b[32m'
YELLOW='\03b[33m'
RED='\03b[31m'
RESET='\03b[0m'

# ── 检查参数 ──
if [ -z "$1" ]; then
  echo -e "${RED}用法：bash scripts/setup-github.sh <GitHub用户名>${RESET}"
  echo ""
  echo "步骤："
  echo "  1. 打开 https://github.com/new"
  echo "  2. Repository name 填 MagicMind"
  echo "  3. 不要勾选 README / .gitignore / License"
  echo "  4. 点 Create repository"
  echo "  5. 运行：bash scripts/setup-github.sh 你的用户名"
  exit 1
fi

GITHUB_USER="$1"
REPO_URL="https://github.com/${GITHUB_USER}/MagicMind.git"

echo -e "${GREEN}━━━ MagicMind GitHub 配置 ━━━${RESET}"
echo -e "用户：${GITHUB_USER}"
echo -e "仓库：${REPO_URL}"
echo ""

# ── 检查是否已有 remote ──
if git remote get-url origin &>/dev/null; then
  EXISTING=$(git remote get-url origin)
  echo -e "${YELLOW}已配置 remote：${EXISTING}${RESET}"
  read -p "是否覆盖？(y/N) " CONFIRM
  if [ "$CONFIRM" != "y" ] && [ "$CONFIRM" != "Y" ]; then
    echo "已取消"
    exit 0
  fi
  git remote remove origin
fi

# ── 添加 remote ──
git remote add origin "$REPO_URL"
echo -e "${GREEN}✓ 已添加 remote${RESET}"

# ── 推送 ──
echo ""
echo -e "${YELLOW}正在推送到 GitHub...${RESET}"
echo -e "${YELLOW}如果弹出登录窗口，请完成认证。${RESET}"
echo ""

git branch -M main
git push -u origin main

echo ""
echo -e "${GREEN}━━━ 完成！━━━${RESET}"
echo -e "仓库地址：https://github.com/${GITHUB_USER}/MagicMind"
echo ""
echo -e "后续更新只需运行："
echo -e "  bash scripts/push.sh \"更新说明\""
