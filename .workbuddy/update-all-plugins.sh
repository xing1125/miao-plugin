#!/usr/bin/env bash
# 安全合并更新所有 git 插件: 绝不 reset --hard / 覆盖本地改动
set +e
PLUGINS="D:/yunzai-yingbot/Yunzai/app/plugins"
LOG="D:/yunzai-yingbot/Yunzai/app/plugins/miao-plugin/.workbuddy/update-log.txt"
REPOS="Atlas DF-Plugin Guoba-Plugin ZZZ-Plugin ark-plugin liangshi-calc miao-plugin xiaofei-plugin xiaoyao-cvs-plugin yenai-plugin"
: > "$LOG"
log(){ echo "$*" | tee -a "$LOG"; }
for repo in $REPOS; do
  d="$PLUGINS/$repo"
  log "================ $repo ================"
  if [ ! -e "$d/.git" ]; then log "跳过: 非git仓库"; continue; fi
  cd "$d" || { log "cd失败"; continue; }
  rm -f .git/index.lock
  branch=$(git symbolic-ref --short HEAD 2>/dev/null || echo "(detached)")
  upstream=$(git rev-parse --abbrev-ref --symbolic-full-name @{u} 2>/dev/null)
  log "分支=$branch 上游=${upstream:-无}"
  if [ -z "$upstream" ]; then log "无上游跟踪, 跳过"; continue; fi
  before=$(git rev-parse HEAD)
  out=$(git pull --no-edit 2>&1); code=$?
  if [ $code -ne 0 ]; then
    if echo "$out" | grep -qE "本地修改将被合并操作覆盖|would be overwritten|未跟踪的工作区文件|untracked working tree"; then
      log "⚠ 本地/未跟踪文件阻塞, 采用 stash 安全更新"
      git stash push -m "auto-update-$(date +%s)" >/dev/null 2>&1
      out=$(git pull --no-edit 2>&1); code=$?
      log "$out"
      if [ $code -eq 0 ]; then
        pop=$(git stash pop 2>&1); pc=$?
        log "$pop"
        if [ $pc -ne 0 ]; then
          log "!! stash pop 冲突：已停下，绝不丢弃任何本地改动"
          log "   现场：stash 仍在（git stash list），工作区可能带冲突标记"
          log "   处理：人工解决后 git stash drop；或再试 git stash pop"
          log "   本插件本次更新中止，请人工介入（不要用 checkout HEAD -- . 清场）"
          break
        fi
      else
        log "stash 后 pull 仍失败, 还原 stash"; git stash pop >/dev/null 2>&1
      fi
    else
      log "⚠ pull 失败(非本地改动类):"; log "$out"
    fi
  else
    log "$out"
  fi
  after=$(git rev-parse HEAD)
  if [ "$before" != "$after" ]; then log "✅ 已更新: $before -> $after"; else log "ℹ 已是最新(无变更)"; fi
done
log "================ 全部插件处理完毕 ================"
