#!/usr/bin/env bash
# ⛔ 本脚本已废弃（2026-10-16）
#
# 原实现用 `git stash push -u` 暂存本地改动 —— 但 **stash 内部会硬重置工作区**，
# 而当时 18 个主题文件处于 skip-worktree（git 对其改动"视而不见"），
# 结果是：这些文件的本地内容既不进 stash、又被重置成上游版，永久丢失。
# 2026-08-31 与 2026-10-16 05:21 两次丢数据均由此产生（后者导致角色面板退回老模板）。
#
# 请改用安全入口：
echo "⛔ update-merge.sh 已废弃（它的 stash 会毁掉本地定制）"
echo "   → 请执行： bash .workbuddy/update-safe.sh"
echo "   （原理：本地定制已是显式提交，merge 只能报冲突、不会静默覆盖；且带快照与自动回滚）"
exit 1
