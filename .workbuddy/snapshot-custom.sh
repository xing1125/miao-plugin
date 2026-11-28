#!/usr/bin/env bash
# 本地定制快照：把「不在上游、丢了就要重做」的东西整份复制到插件仓库之外。
# 用法：bash .workbuddy/snapshot-custom.sh        （自动按日期_时分建目录）
set -u
P="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BK_ROOT="/d/yunzai-yingbot/_miao-custom-backup"
BK="$BK_ROOT/$(date +%Y-%m-%d_%H%M)"
mkdir -p "$BK"/{apps,character,cont,tools,theme-skipworktree}

cd "$P" || exit 1
echo "==> 快照到 $BK"

# 1) 18 个主题/面板文件（本地定制，最易被 merge 覆盖）
LIST="$P/.workbuddy/skip-worktree-list.txt"
if [ ! -f "$LIST" ]; then
  git ls-files -v | grep '^S' | awk '{print $2}' > "$LIST"
fi
while read -r f; do
  [ -n "$f" ] || continue
  mkdir -p "$BK/theme-skipworktree/$(dirname "$f")"
  cp "$f" "$BK/theme-skipworktree/$f" 2>/dev/null
done < "$LIST"
echo "    ✓ 主题/面板文件 $(find "$BK/theme-skipworktree" -type f | wc -l) 个"

# 2) wave 卡 + 主题 + 素材
cp -f resources/character/profile-detail-wave.css resources/character/profile-detail-wave.html "$BK/character/" 2>/dev/null
cp -f resources/character/blue-glass-theme.css "$BK/character/" 2>/dev/null
cp -f resources/common/cont/game-gs.webp resources/common/cont/game-sr.webp "$BK/cont/" 2>/dev/null
echo "    ✓ wave 卡 / 主题 / 游戏 logo"

# 3) 工具与笔记 + 当前 git 状态指纹
cp -f .workbuddy/*.sh "$BK/tools/" 2>/dev/null
cp -r .workbuddy/memory "$BK/tools/memory" 2>/dev/null
cp -f .workbuddy/wave-render/*.mjs .workbuddy/wave-render/*.css "$BK/tools/" 2>/dev/null
{
  echo "# 快照时 git 状态指纹（用于事后比对）"
  echo "HEAD: $(git rev-parse HEAD)"
  echo "skip-worktree 数量: $(git ls-files -v | grep -c '^S')"
  echo "getCardData 计数: $(grep -c getCardData apps/profile/ProfileDetail.js 2>/dev/null)"
  echo "ProfileDetail.js 大小: $(wc -c < apps/profile/ProfileDetail.js 2>/dev/null)"
} > "$BK/FINGERPRINT.txt"

echo "    ✓ 工具 / 笔记 / 指纹"
echo "==> 完成：$(find "$BK" -type f | wc -l) 个文件，$(du -sh "$BK" | cut -f1)"
echo "$BK" | tee "$BK_ROOT/LATEST.txt"   # 最后一行必须输出路径，供调用方 `tail -1` 捕获
