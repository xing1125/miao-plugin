#!/usr/bin/env bash
# miao-plugin 上游更新「检查」脚本 —— 只读，绝不改动本地任何文件
# 作用：fetch 上游（只更新远程引用），对比本地 HEAD 与上游分支，报告是否有新提交。
#       有更新时提醒你手动跑 update-safe.sh 做安全合并；本脚本本身绝不 merge / reset。
# 用法：bash .workbuddy/check-upstream.sh            （可加 UPR=origin / UPR_BRANCH=master 覆盖）
set -u
P="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$P" || exit 1

# 上游远端自动探测：与 update-safe.sh 口径一致
#   - 未 fork：origin 即上游；fork 后：origin 是自己的仓库，上游挂在 upstream
UPR="${UPR:-}"
if [ -z "$UPR" ]; then
  if git remote get-url upstream >/dev/null 2>&1; then UPR="upstream"; else UPR="origin"; fi
fi
UPR_BRANCH="${UPR_BRANCH:-master}"

git remote get-url "$UPR" >/dev/null 2>&1 || { echo "!! 远端 $UPR 不存在，已中止"; exit 1; }

# 只 fetch，不合并。fetch 只更新 refs/remotes/$UPR/*，不碰工作区、不碰本地分支。
git fetch "$UPR" >/dev/null 2>&1 || { echo "!! fetch 失败（网络？），本地未改动"; exit 1; }

LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse "$UPR/$UPR_BRANCH" 2>/dev/null)"

if [ "$LOCAL" = "$REMOTE" ]; then
  echo "OK 无更新：本地已与 $UPR/$UPR_BRANCH 一致（$(git log --oneline -1 --format='%h %s' HEAD)）"
  exit 0
fi

# 本地是否落后（上游有本地没有的新提交）
BEHIND="$(git rev-list --count HEAD.."$UPR/$UPR_BRANCH" 2>/dev/null)"
AHEAD="$(git rev-list --count "$UPR/$UPR_BRANCH"..HEAD 2>/dev/null)"

if [ "$BEHIND" = "0" ]; then
  echo "OK 无新提交：上游 $UPR/$UPR_BRANCH 没有本地缺的内容（本地另有 $AHEAD 个自己的提交）"
  echo "    上游最新: $(git log --oneline -1 --format='%h %s' "$UPR/$UPR_BRANCH")"
  exit 0
fi

echo "UPD 有更新：上游 $UPR/$UPR_BRANCH 领先本地 $BEHIND 个提交（本地另有 $AHEAD 个自己的提交）"
echo "    上游最新: $(git log --oneline -1 --format='%h %s' "$UPR/$UPR_BRANCH")"
echo "    本地当前: $(git log --oneline -1 --format='%h %s' HEAD)"
echo ""
echo "    如需同步，请手动执行安全合并（会先快照、失败自动回滚，绝不覆盖本地定制）："
echo "      bash .workbuddy/update-safe.sh"
exit 0
