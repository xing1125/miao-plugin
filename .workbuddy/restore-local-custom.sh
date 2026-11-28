#!/usr/bin/env bash
# 从快照恢复本地定制：18 个 skip-worktree 文件 + 重新打上保护标记 + wave 卡文件
# 用法：bash .workbuddy/restore-local-custom.sh /d/yunzai-yingbot/_miao-custom-backup/2026-10-16_0446
set -u
BK="${1:-}"
P="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ -z "$BK" ] || [ ! -d "$BK/theme-skipworktree" ]; then
  echo "!! 用法：bash .workbuddy/restore-local-custom.sh <快照目录>"
  echo "   可用快照："; ls -1d /d/yunzai-yingbot/_miao-custom-backup/*/ 2>/dev/null | tail -5
  exit 1
fi

LIST="$P/.workbuddy/skip-worktree-list.txt"
cd "$BK/theme-skipworktree" || exit 1
find . -type f | sed 's|^\./||' > "$LIST"
echo "[1/4] 恢复 $(wc -l < "$LIST") 个 skip-worktree 文件"
while read -r f; do
  [ -n "$f" ] || continue
  mkdir -p "$P/$(dirname "$f")"
  cp "$BK/theme-skipworktree/$f" "$P/$f" && echo "  ✓ $f"
done < "$LIST"

cd "$P" || exit 1
echo "[2/4] 重新打上 skip-worktree 保护"
xargs -a "$LIST" git update-index --skip-worktree
echo "  → 当前 skip-worktree 数量: $(git ls-files -v | grep -c '^S')（应为 18）"

echo "[3/4] 恢复 wave 卡与素材"
[ -d "$BK/character" ] && cp -f "$BK/character/"* resources/character/ 2>/dev/null && echo "  ✓ wave 卡 css/html"
[ -d "$BK/cont" ] && cp -f "$BK/cont/"* resources/common/cont/ 2>/dev/null && echo "  ✓ 游戏 logo 素材"

echo "[4/4] 校验"
echo -n "  ProfileDetail.js 含 getCardData: "; grep -c "getCardData" apps/profile/ProfileDetail.js || true
echo -n "  wave 模板存在: "; [ -f resources/character/profile-detail-wave.html ] && echo yes || echo "!! NO"
echo "完成 → 请重启 bot（ark 覆盖在 import 时生效）"
