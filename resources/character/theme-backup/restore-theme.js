/**
 * restore-theme.js
 * Restore blue-glass theme + all local modifications after miao-plugin re-clone.
 *
 * Usage:
 *   node restore-theme.js [pluginRoot]
 *
 * - If this script lives inside the plugin (resources/character/theme-backup/),
 *   pluginRoot is auto-detected.
 * - If you run it from an external backup folder, pass the plugin path:
 *   node restore-theme.js "D:/yunzai-yingbot/Yunzai/app/plugins/miao-plugin"
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const scriptDir = __dirname
// Auto-detect plugin root when script is inside the plugin
const guessRoot = path.resolve(scriptDir, '..', '..', '..')
const pluginRoot = process.argv[2] ? path.resolve(process.argv[2]) : guessRoot

const backupDir = scriptDir
const filesDir = path.join(backupDir, 'files')
const patchFile = path.join(backupDir, 'local-mods-20260828.patch')

// Untracked theme files: relative target path -> backup file name in files/
const untrackedFiles = [
  ['resources/character/blue-glass-theme.css', 'blue-glass-theme.css'],
  ['resources/character/imgs/bg-custom.png', 'bg-custom.png'],
  ['resources/character/imgs/bg-custom.jpg', 'bg-custom.jpg'],
  ['resources/character/preview-bg-custom.html', 'preview-bg-custom.html'],
]

// Tracked files we keep full copies of (fallback when patch fails)
const trackedCopies = [
  'apps/character/AvatarCard.js',
  'apps/help/Help.js',
  'resources/character/profile-detail.html',
  'resources/common/layout/default.html',
  'resources/common/layout/elem.html',
  'apps/profile/ProfileRank.js',
  'resources/character/rank-profile-list.html',
]

// Files whose fixes are NOT contained in local-mods-20260828.patch
// (added later: WeChat/ComWeChat avatar fix, 2026-08-28 evening).
// These must be restored unconditionally, even when the patch applies cleanly,
// otherwise the group-rank avatar fix would be silently lost.
const alwaysRestore = [
  'apps/profile/ProfileRank.js',
  'resources/character/rank-profile-list.html',
]

let ok = true

console.log('[1/3] Restoring untracked theme files...')
for (const [rel, name] of untrackedFiles) {
  const src = path.join(filesDir, name)
  const dst = path.join(pluginRoot, rel)
  try {
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.copyFileSync(src, dst)
    console.log('  restored:', rel)
  } catch (e) {
    ok = false
    console.log('  FAILED:', rel, e.message)
  }
}

console.log('[2/3] Applying local modifications patch (git apply --3way)...')
let patched = false
try {
  execSync(`git apply --3way "${patchFile}"`, { cwd: pluginRoot, stdio: 'pipe' })
  patched = true
  console.log('  patch applied cleanly.')
} catch (e) {
  console.log('  patch did not apply cleanly (upstream may have changed these files).')
}

console.log('[3/4] Fallback for theme-critical tracked files...')
if (patched) {
  console.log('  skipped (patch already applied).')
} else {
  for (const rel of trackedCopies) {
    const src = path.join(filesDir, rel)
    const dst = path.join(pluginRoot, rel)
    try {
      if (fs.existsSync(src)) {
        fs.mkdirSync(path.dirname(dst), { recursive: true })
        fs.copyFileSync(src, dst)
        console.log('  copied backup:', rel)
      }
    } catch (e) {
      ok = false
      console.log('  FAILED:', rel, e.message)
    }
  }
}

console.log('[4/4] Restoring post-patch fixes (WeChat avatar fix)...')
for (const rel of alwaysRestore) {
  const src = path.join(filesDir, rel)
  const dst = path.join(pluginRoot, rel)
  try {
    if (fs.existsSync(src)) {
      fs.mkdirSync(path.dirname(dst), { recursive: true })
      fs.copyFileSync(src, dst)
      console.log('  restored:', rel)
    } else {
      console.log('  missing in backup, skipped:', rel)
    }
  } catch (e) {
    ok = false
    console.log('  FAILED:', rel, e.message)
  }
}

// Re-apply skip-worktree so future updates do not overwrite local mods
console.log('Re-applying skip-worktree marks...')
const protectedFiles = [...new Set([
  ...trackedCopies,
  'apps/profile.js',
  'apps/profile/ProfileDetail.js',
  'apps/profile/ProfileRank.js',
  'resources/character/character-card.html',
  'resources/character/rank-profile-list.html',
  'resources/common/common.css',
  'resources/stat/abyss-pct.html',
  'resources/stat/abyss-summary.html',
  'resources/stat/hard-summary.html',
  'resources/stat/role-card-exchange.html',
  'resources/stat/role-card.html',
  'resources/stat/role-summary.html',
  'resources/wiki/calendar.html',
])]
for (const rel of protectedFiles) {
  try {
    execSync(`git update-index --skip-worktree "${rel}"`, { cwd: pluginRoot, stdio: 'pipe' })
  } catch (e) {
    console.log('  skip-worktree failed:', rel)
  }
}
console.log('Done.', ok ? '' : '(with errors, see above)')
