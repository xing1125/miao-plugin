# 蓝玻璃主题 · 防更新覆盖方案

本目录是 miao-plugin 蓝玻璃主题及全部本地自定义的**备份与恢复包**。
（另一份相同备份在插件外：`D:/yunzai-yingbot/miao-theme-backup/`，防止整个插件目录被删除重装。）

## 保护机制（已生效）

对全部 19 个本地修改过的 git 跟踪文件执行了：

```
git update-index --skip-worktree <file>
```

效果：

- `#喵喵更新`（git pull）**正常进行，不再报冲突**；这些文件被 git 跳过，本地改动原样保留。
- 强制更新（`git reset --hard`）也不会动这些文件。
- 主题新增文件（`blue-glass-theme.css`、`imgs/bg-custom.*`、`preview-bg-custom.html`、`character-img/` 角色图库等）属于未跟踪文件，git 更新**从不触碰**，天然安全。

代价：被标记的文件**收不到上游对它们的后续改动**（如 ProfileRank.js 的上游新功能）。这是本地自定义的固有取舍。

## 目录内容

| 文件 | 说明 |
|---|---|
| `local-mods-20260828.patch` | 全部 19 个本地修改文件的完整 diff（2026-08-28 快照） |
| `files/` | 主题关键文件完整副本：7 个被修改的跟踪文件 + 主题 CSS + 底图 + 预览 |
| `restore-theme.js` | 一键恢复脚本（重装插件后使用） |

## 群排行头像修复（2026-08-28，微信适配器兼容）

**问题**：`#XXX排行` 里所有成员头像都是空白圆圈。

**根因**：本 Bot 走 ComWeChat（微信）适配器，而 miao-plugin 的排行头像逻辑是为 QQ 写的。
`e.group.pickMember(qq).getAvatarUrl()` 在微信适配器下返回 `wx.avatar`，协议端未上报头像时
给出的是**字符串 `"null"`**。原代码只用 `if (img)` 判断，`"null"` 是 truthy 于是被当成合法
URL 写进 `qqFace`，模板渲染出 `background-image:url(null)` → 图片加载失败变空圆；更糟的是它
占住了 `{{if ds.qqFace}}` 的真分支，导致**角色立绘兜底也被跳过**。

**修复**（两处，均已 skip-worktree 保护）：

1. `apps/profile/ProfileRank.js` — 只接受 `http(s)://` / `data:image/` / `file://` 开头的
   头像地址，脏值一律丢弃，自动回退角色立绘 `face.webp`。
2. `resources/character/rank-profile-list.html` — 模板层加同样的前缀校验，作为纵深防御
   （防止其它插件写入脏值）。

**效果**：协议端能上报真实微信头像 → 显示微信头像；上报不了 → 显示角色头像。两种情况都不会
再出现空白圆圈。

回归测试脚本：`.workbuddy/test-avatar-filter.mjs`（`node .workbuddy/test-avatar-filter.mjs`）。

## 什么时候需要做什么

| 场景 | 需要做的 |
|---|---|
| 日常 `#喵喵更新` | **什么都不用做**，skip-worktree 自动保护 |
| 强制更新 | **什么都不用做**，本地改动和未跟踪文件都在 |
| 删除插件目录重装 / 重新克隆 | 运行恢复脚本（见下） |

## 重装后一键恢复

```bash
cd Yunzai/app/plugins/miao-plugin
# 若插件内备份还在：
node resources/character/theme-backup/restore-theme.js
# 若用了插件外备份：
node "D:/yunzai-yingbot/miao-theme-backup/restore-theme.js" "D:/yunzai-yingbot/Yunzai/app/plugins/miao-plugin"
```

脚本流程：① 复制主题文件 → ② `git apply --3way` 恢复全部 19 个文件的改动 → ③ 补丁失败时退回整文件覆盖 → ④ 重新打 skip-worktree 标记。

## 手动恢复（补丁冲突时）

```bash
cd Yunzai/app/plugins/miao-plugin
git apply --3way local-mods-20260828.patch        # 优先
git apply --reject local-mods-20260828.patch      # 部分应用，冲突生成 .rej 文件手工合并
```

主题核心改动只有 5 处（必要时手动补）：

1. `resources/common/layout/default.html` — `</head>` 前加主题 CSS 链接
2. `resources/common/layout/elem.html` — 同上
3. `resources/character/profile-detail.html` — css block 内加同一链接
4. `apps/help/Help.js` — 两处 render 数据加 `bodyClass: 'help-page'`
5. `apps/character/AvatarCard.js` — render 数据加 `bodyClass: 'card-page'`

链接内容：

```html
<link rel="stylesheet" type="text/css" href="{{_res_path}}/character/blue-glass-theme.css"/>
```

## 解除保护（如果想回到跟随上游）

```bash
cd Yunzai/app/plugins/miao-plugin
git ls-files -v | grep ^S | cut -c3- | xargs git update-index --no-skip-worktree
```

解除后建议先备份，`git checkout -- <file>` 可丢弃本地改动回到上游版本。
