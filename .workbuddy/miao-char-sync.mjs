#!/usr/bin/env node
/**
 * miao-char-sync.mjs — 把 Hakush.in(nanoka 底层源) 的角色数据接入 miao-plugin
 * 用法（在 Bot 服务器/本机，需有外网）：
 *   node miao-char-sync.mjs inspect <id>          # 拉取并 dump 原始 JSON，打印顶层字段（先跑这个看真实结构）
 *   node miao-char-sync.mjs inject  <id>          # 转换并写入 miao（默认 dry-run，加 --write 才真写）
 *   node miao-char-sync.mjs scan                  # 扫描 Hakush 角色列表，注入本地缺失的（默认 dry-run）
 *   node miao-char-sync.mjs art --id <id> [--write] [--promo-only] [--native]   # 给指定角色建立/补齐立绘库（默认 dry-run）
 *   node miao-char-sync.mjs art --all-missing [--write] [--promo-only] [--native] # 给所有缺立绘的角色补齐（纯增量，不覆盖手动收集）
 *   注：--native 额外把 Genshin 游戏资源（UI_AvatarIcon / Gacha / NameCard / Constellation / Talent）转 webp 落到
 *       meta-gs/character/<名>/imgs|icons/，使原生 #命座/#天赋 面板图标也能渲染（原生 imgs/icons 由文件夹推导，非 data.json）。
 *   注：--promo-only 只抓真·立绘（figure/cover/banner + 卡池大图 UI_Gacha_AvatarImg），无宣发源则跳过，不抓游戏 UI 图标兜底。
 * 立绘抓取说明：
 *   - 每角色抓 4 张 webp 落 resources/character-img/<名>/01..04.webp；插件原生支持 webp 读取。
 *   - 来源：优先 Hakush 角色 JSON 的 figure/cover/banner（宣发立绘）+ 卡池大图 UI_Gacha_AvatarImg；
 *     Hakush 真·立绘不足 4 张时，由 Ambr(gi.yatta.moe, 免费无鉴权) 备选真·立绘补足；
 *     --promo-only 下绝不抓游戏 UI 图标（UI_AvatarIcon / Side / NameCard）兜底。
 *   - webp 由 images.weserv.nl 在线转换（免本地装转换库）；如代理不可用可改 WESERV 常量。
 *   - 仅对新角色/缺图角色生效；已有图的角色自动跳过，绝不覆盖手动收集。
 * 说明：
 *   - 本环境无外网，无法实跑；映射字段按 hakushin-py 模型推断，⚠️ 首次 inspect 后按需微调 MAP 区。
 *   - dry-run 只打印将要写入的内容，不改动任何文件；确认无误加 --write。
 *   - 任何写入前自动备份 data.json 到 .workbuddy/backup/。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const MIAO_ROOT = process.env.MIAO_ROOT || path.resolve(__dirname, '..') // 脚本在 <root>/.workbuddy/
const CENTRAL = path.join(MIAO_ROOT, 'resources/meta-gs/character/data.json')
const CHAR_DIR = path.join(MIAO_ROOT, 'resources/meta-gs/character')
const HAKUSH = 'https://api.hakush.in/gi/data'
const BACKUP_DIR = path.join(__dirname, 'backup')
const HAKUSH_ASSET = 'https://api.hakush.in/gi/assets'   // 游戏内 UI 资源（icon/side/gacha/namecard 等）
const WESERV = 'https://images.weserv.nl'                // 在线图片代理：把任意图在线转 webp（免本地装转换库）
const PROMO_FIELDS = ['figure', 'cover', 'banner']       // Hakush 角色 JSON 里可能含的"宣发立绘"字段（优先于游戏资源）
const ART_DIR = path.join(MIAO_ROOT, 'resources/character-img')

// ===== 映射区（⚠️ 按 hakushin-py 模型推断，字段名以 inspect 输出为准）=====
const ELEM = { Hydro: 'hydro', Pyro: 'pyro', Cryo: 'cryo', Electro: 'electro', Anemo: 'anemo', Geo: 'geo', Dendro: 'dendro' }
const WEAPON = { Sword: 'sword', Claymore: 'claymore', Polearm: 'polearm', Bow: 'bow', Catalyst: 'catalyst' }

const dryRun = !process.argv.includes('--write')

async function getJSON (url) {
  const r = await fetch(url, { headers: { 'Accept-Language': 'zh-CN' } })
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`)
  return r.json()
}

// 取中文名：names.zh > names.cn > name
function zhName (raw) {
  const n = raw.names || {}
  return n.zh || n.cn || raw.name || raw.id?.toString?.() || ''
}

// Hakush 原始 → miao 详情 data.json
function mapDetail (raw, id) {
  const name = zhName(raw)
  const elem = ELEM[raw.element] || (raw.element || '').toLowerCase()
  const weapon = WEAPON[raw.weapon] || (raw.weapon || '').toLowerCase()
  const star = raw.rarity || 5

  // 命座：constellations[0..5] → cons "1".."6"
  const cons = {}
  ;(raw.constellations || []).forEach((c, i) => {
    if (i >= 6) return
    cons[String(i + 1)] = { name: c.name || `C${i + 1}`, desc: splitDesc(c.description || c.desc || '') }
  })

  // 天赋：skillTalents 通常顺序 [普攻, 战技, 爆发]
  const skills = raw.skillTalents || raw.skills || []
  const talent = {}
  const slot = ['a', 'e', 'q']
  skills.slice(0, 3).forEach((s, i) => {
    talent[slot[i]] = {
      id: Number(s.id) || 0,
      name: s.name || slot[i],
      desc: splitDesc(s.description || s.desc || ''),
      tables: []
    }
  })

  // 被动
  const passive = (raw.passiveTalents || raw.passives || []).map((p) => ({
    name: p.name || '被动',
    desc: splitDesc(p.description || p.desc || '')
  }))

  const detail = {
    id: Number(id),
    name,
    abbr: name,
    title: raw.title || '',
    star,
    elem,
    weapon,
    talentId: Object.fromEntries(skills.slice(0, 3).map((s, i) => [String(s.id || 0), slot[i]])),
    talentCons: { a: 0, e: 3, q: 5 },
    talent,
    cons,
    passive,
    baseAttr: {
      hp: raw.base_hp || 0,
      atk: raw.base_atk || 0,
      def: raw.base_def || 0
    }
  }
  return detail
}

// miao 的 desc 是 html 字符串数组；Hakush 是纯文本，按空行/换行切分
function splitDesc (txt) {
  if (!txt) return ['']
  return String(txt).split(/\n+/).map((s) => s.trim()).filter(Boolean)
}

// ===== 立绘库抓取（接进 sync：注入新角色后顺手抓图；也可 art 命令独立/批量补齐）=====
function assetUrl (name) {
  if (/^https?:\/\//i.test(name)) return name
  const base = String(name).replace(/\.(png|jpe?g|webp)$/i, '')
  return `${HAKUSH_ASSET}/${base}.png`
}

function weservUrl (target) {
  return `${WESERV}/?url=${encodeURIComponent(target)}&output=webp&q=85`
}

// 收集候选图（最多 4 张）
//   真·立绘（质量高）：Hakush 宣发字段 figure/cover/banner + 卡池大图 UI_Gacha_AvatarImg
//   游戏 UI 图标/名片（非真·立绘，仅兜底）：UI_AvatarIcon / UI_AvatarIcon_Side / UI_NameCardPic
//   promoOnly=true 时只用真·立绘，无则跳过（不抓图标）
function collectCandidates (raw, id, { promoOnly = false } = {}) {
  const promo = []
  for (const f of PROMO_FIELDS) {
    const v = raw && raw[f]
    if (v && typeof v === 'string' && v.trim()) promo.push(v.trim())
  }
  promo.push(`UI_Gacha_AvatarImg_${id}`)
  const chrome = [
    `UI_AvatarIcon_${id}`,
    `UI_AvatarIcon_Side_${id}`,
    `UI_NameCardPic_${id}_P`
  ]
  const cands = promoOnly ? promo : [...promo, ...chrome]
  const seen = new Set()
  const out = []
  for (const c of cands) {
    const norm = assetUrl(c).replace(/\.png$/i, '')
    if (seen.has(norm)) continue
    seen.add(norm)
    out.push(assetUrl(c))
  }
  return out.slice(0, 4)
}

// 备选真·立绘图源：Ambr (gi.yatta.moe) 免费、无需鉴权。
// 2026-12-13 修正：① 端点是 /api/v2/chs/avatar/<id>（原 /api/v2/characters 是错的，恒 404）；
//   ② Ambr 的角色 JSON 只有 icon（形如 UI_AvatarIcon_Vodyanitsa），真图在 yatta 的 UI 资源目录，
//   按内部名而不是数字 id 命名 → 用 icon 反推内部名再拼资源 URL。
//   实测：UI_Gacha_AvatarImg_<内部名>.png = 卡池大立绘（真立绘，~1MB）；UI_AvatarIcon[_Side] 为图标兜底。
const AMBR_LIST = 'https://gi.yatta.moe/api/v2/chs/avatar'
const AMBR_ONE = `${AMBR_LIST}/`
const YATTA_UI = 'https://gi.yatta.moe/assets/UI'

/** Ambr 角色索引（id → {icon,name}），失败返回空 Map，只拉一次 */
let _ambrIndex = null
async function ambrIndex () {
  if (_ambrIndex) return _ambrIndex
  _ambrIndex = new Map()
  try {
    const json = await getJSON(AMBR_LIST)
    const items = (json && json.data && json.data.items) || {}
    for (const [k, v] of Object.entries(items)) {
      const id = String((v && v.id) ?? k)
      _ambrIndex.set(id, v)
    }
  } catch (e) {
    console.log(`  ⚠️ Ambr 角色索引拉取失败：${e.message}`)
  }
  return _ambrIndex
}

/** 由 Ambr 的 icon 字段反推内部资源名：UI_AvatarIcon_Vodyanitsa → Vodyanitsa */
function internalNameOf (icon) {
  const m = /^UI_AvatarIcon_(.+)$/.exec(String(icon || '').trim())
  return m ? m[1] : null
}

/** 用 Ambr 的 icon → 内部名 → yatta UI 资源，返回候选图（gacha 优先，promoOnly 只给真立绘） */
async function collectAltCandidates (id, { promoOnly = true } = {}) {
  try {
    let entry = (await ambrIndex()).get(String(id))
    if (!entry) {
      const json = await getJSON(`${AMBR_ONE}${id}`)
      entry = (json && json.data) || null
    }
    const name = internalNameOf(entry && entry.icon)
    if (!name) return []
    const gacha = `${YATTA_UI}/UI_Gacha_AvatarImg_${name}.png`
    if (promoOnly) return [gacha]
    return [gacha, `${YATTA_UI}/UI_AvatarIcon_${name}.png`, `${YATTA_UI}/UI_AvatarIcon_Side_${name}.png`]
  } catch {
    return []
  }
}

/** Hakush 是否还活着（挂了就别再拿它的 URL 去试，白等超时）；只探一次 */
let _hakushAlive = null
async function hakushReachable () {
  if (_hakushAlive !== null) return _hakushAlive
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 6000)
    const r = await fetch(`${HAKUSH_ASSET}/UI/UI_AvatarIcon_Ambor.png`, { signal: ctrl.signal })
    clearTimeout(t)
    _hakushAlive = r.ok || r.status === 404 // 能应答即视为在线（404 只是名字不对）
  } catch {
    _hakushAlive = false
  }
  return _hakushAlive
}

async function fetchOne (target, dest, write) {
  const url = weservUrl(target)
  if (!write) {
    console.log(`    [dry] → ${path.basename(dest)}  (源 ${target})`)
    return false
  }
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 20000)
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'Accept-Language': 'zh-CN', 'User-Agent': 'Mozilla/5.0' } })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const ct = r.headers.get('content-type') || ''
    if (!/^image\/(webp|jpe?g|png|gif|bmp)$/i.test(ct)) throw new Error(`非图片响应(${ct || 'unknown'})`)
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length < 500) throw new Error('文件过小，疑似失败')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, buf)
    console.log(`    ✅ ${path.basename(dest)} (${buf.length} B)`)
    return true
  } catch (e) {
    console.log(`    ⚠️ 跳过 ${path.basename(dest)}: ${e.message}`)
    return false
  } finally {
    clearTimeout(t)
  }
}

// 建立/补齐角色立绘库：resources/character-img/<name>/01..04.webp（纯增量，绝不覆盖已有图）
async function fetchCharacterArt (name, id, raw, { write = false, promoOnly = false } = {}) {
  const dir = path.join(ART_DIR, name)
  if (fs.existsSync(dir)) {
    const have = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    if (have.length >= 1) {
      console.log(`  ℹ️ ${name} 已有 ${have.length} 张立绘，跳过（不覆盖手动收集）。`)
      return
    }
  }
  // 数据源选择：Hakush 在线才用它的（按 id 命名）；已下线（2026-12 起 api.hakush.in ECONNREFUSED）
  // 就直接走 Ambr→yatta，避免每个角色都白等 4 次超时。
  const hakushOk = await hakushReachable()
  let cands = hakushOk ? collectCandidates(raw || {}, id, { promoOnly }) : []
  if (!cands.length) {
    // promo-only 且 Hakush 真·立绘不足 4 张时，用备选源（Ambr）补足真·立绘，不退回抓 UI 图标
    const alt = await collectAltCandidates(id, { promoOnly })
    if (alt.length) {
      const seen = new Set(cands.map((u) => u.replace(/\.(png|webp)$/i, '')))
      for (const u of alt) {
        const norm = u.replace(/\.(png|webp)$/i, '')
        if (!seen.has(norm)) { seen.add(norm); cands.push(u) }
      }
      cands = cands.slice(0, 4)
    }
  }
  if (cands.length === 0) {
    console.log(`  ℹ️ ${name} 无任何立绘源（promo-only 且无备选源），跳过。`)
    return
  }
  console.log(`  🎨 建立立绘库: ${name} (${id})${write ? '' : ' [dry-run]'}${promoOnly ? ' [promo-only]' : ''}`)
  let n = 0
  for (const target of cands) {
    const dest = path.join(dir, `${String(n + 1).padStart(2, '0')}.webp`)
    if (fs.existsSync(dest)) { n++; continue }
    const ok = await fetchOne(target, dest, write)
    if (ok) n++
  }
  console.log(`  → ${name}: 成功 ${n}/${cands.length} 张`)
}

// ===== 原生面板资源抓取（meta-gs/character/<名>/imgs|icons，#命座/#天赋 面板图标用）=====
// 关键事实：原生面板 imgs/icons 完全由 CharImg.getImgs() 按【固定文件名】从文件夹推导（data.json 不含这些字段）。
//   因此只要把正确命名的 webp 丢进对应目录，#命座/#天赋 面板即可渲染图标，无需改 data.json。
//   文件名（与 CharImg.getImgs 一一对应）：
//     imgs/face, side, gacha, splash, card, banner
//     icons/cons-1..6, passive-0..4, talent-a/e/q
//   资源名按 Genshin 游戏资源命名推断；cons/passive 命名不确定，错误命名会被 fetchOne 的"非图片/过小"兜底跳过（绝不写脏文件）。
//   本功能默认 dry-run，加 --write 才真写；纯增量（已存在的文件跳过）。
const nativeImgAssets = (id) => ({
  'imgs/face': `UI_AvatarIcon_${id}`,
  'imgs/side': `UI_AvatarIcon_Side_${id}`,
  'imgs/gacha': `UI_Gacha_AvatarImg_${id}`,
  'imgs/splash': `UI_Gacha_AvatarImg_${id}`,
  'imgs/card': `UI_NameCardPic_${id}_P`,
  'imgs/banner': `UI_NameCardPic_${id}_P`
})
// talent 图标用真实技能 id（来自 data.json talentId，可靠）；cons/passive 用 avatar 级命名（不确定，靠兜底）
function nativeIconAssets (id, talentIdMap = {}) {
  const slotToId = {}
  for (const [sid, slot] of Object.entries(talentIdMap || {})) slotToId[slot] = sid
  const icons = {}
  for (let i = 1; i <= 6; i++) icons[`icons/cons-${i}`] = `UI_AvatarConstellation_${id}_C${i}`
  for (let i = 0; i <= 4; i++) icons[`icons/passive-${i}`] = `UI_Talent_${id}_S${i + 1}` // 命名不确定，靠兜底
  for (const slot of ['a', 'e', 'q']) {
    const sid = slotToId[slot]
    icons[`icons/talent-${slot}`] = sid ? `UI_Talent_${sid}` : `UI_Talent_${id}_${slot.toUpperCase()}`
  }
  return icons
}

async function fetchNativeAssets (name, id, { write = false, talentIdMap = {} } = {}) {
  const base = path.join(CHAR_DIR, name)
  const assets = { ...nativeImgAssets(id), ...nativeIconAssets(id, talentIdMap) }
  console.log(`  🖼️ 原生面板资源: ${name} (${id})${write ? '' : ' [dry-run]'}`)
  let n = 0
  let skip = 0
  for (const [rel, asset] of Object.entries(assets)) {
    const dest = path.join(base, `${rel}.webp`)
    if (fs.existsSync(dest)) { skip++; continue }
    const ok = await fetchOne(assetUrl(asset), dest, write)
    if (ok) n++
  }
  console.log(`  → ${name}: 原生资源成功 ${n}/${Object.keys(assets).length} 张（跳过 ${skip} 已存在）`)
}

function centralEntry (detail) {
  return {
    id: detail.id,
    name: detail.name,
    abbr: detail.abbr,
    star: detail.star,
    elem: detail.elem,
    weapon: detail.weapon,
    talentId: detail.talentId,
    talentCons: detail.talentCons,
    eta: Date.now()
  }
}

function backupCentral () {
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true })
  const ts = new Date().toISOString().replace(/[:.]/g, '-')
  fs.copyFileSync(CENTRAL, path.join(BACKUP_DIR, `data-${ts}.json`))
}

async function cmdInspect (id) {
  const raw = await getJSON(`${HAKUSH}/character/${id}.json`)
  const dump = path.join(__dirname, `hakush-raw-${id}.json`)
  fs.writeFileSync(dump, JSON.stringify(raw, null, 2))
  console.log(`已 dump 原始 JSON → ${dump}`)
  console.log('顶层字段:', Object.keys(raw).join(', '))
  if (raw.names) console.log('多语言名:', JSON.stringify(raw.names))
  console.log('element/weapon/rarity:', raw.element, '/', raw.weapon, '/', raw.rarity)
  console.log('constellations 数:', (raw.constellations || []).length)
  console.log('skillTalents 数:', (raw.skillTalents || raw.skills || []).length)
  console.log('passiveTalents 数:', (raw.passiveTalents || raw.passives || []).length)
}

async function cmdInject (id) {
  const raw = await getJSON(`${HAKUSH}/character/${id}.json`)
  const detail = mapDetail(raw, id)
  const entry = centralEntry(detail)
  console.log(`\n[${dryRun ? 'DRY-RUN' : 'WRITE'}] 角色: ${detail.name} (${id}) ${detail.star}★ ${detail.elem}/${detail.weapon}`)
  console.log(`  命座数: ${Object.keys(detail.cons).length}, 天赋槽: ${Object.keys(detail.talent).join('/')}, 被动数: ${detail.passive.length}`)
  console.log('  中心条目:', JSON.stringify(entry))
  if (dryRun) {
    console.log('  （dry-run）未写入。确认映射无误后加 --write。')
    return
  }
  backupCentral()
  const central = JSON.parse(fs.readFileSync(CENTRAL, 'utf8'))
  central[id] = entry
  fs.writeFileSync(CENTRAL, JSON.stringify(central, null, 2))
  const dir = path.join(CHAR_DIR, detail.name)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(detail, null, 2))
  console.log(`  ✅ 已写入：中心 data.json + ${detail.name}/data.json`)
  console.log(`     试跑：#${detail.name}命座  /  #${detail.name}天赋`)
  // 顺手建立立绘库（纯增量；dry-run 时不写图，只打印候选）
  await fetchCharacterArt(detail.name, id, raw, { write: !dryRun })
}

async function cmdScan () {
  let list
  try {
    list = await getJSON(`${HAKUSH}/characters.json`)
  } catch (e) {
    console.log('角色列表接口失败，改用 id 区间扫描（10000100..10000210）。如需自定义：node miao-char-sync.mjs scan --range 10000100 10000210')
    list = null
  }
  const central = JSON.parse(fs.readFileSync(CENTRAL, 'utf8'))
  const have = new Set(Object.keys(central))
  let ids = []
  if (Array.isArray(list)) ids = list.map((x) => Number(x.id || x))
  else if (list && typeof list === 'object') ids = Object.keys(list).map(Number)
  else {
    const [a, b] = process.argv.includes('--range') ? [Number(process.argv[process.argv.indexOf('--range') + 1]), Number(process.argv[process.argv.indexOf('--range') + 2])] : [10000100, 10000210]
    for (let i = a; i <= b; i++) ids.push(i)
  }
  const missing = ids.filter((x) => !have.has(String(x)) && x >= 10000000)
  console.log(`本地已有 ${have.size} 个角色；Hakush 列表 ${ids.length} 个；缺失 ${missing.length} 个：`, missing.join(', '))
  for (const id of missing) {
    console.log(`\n--- 注入 ${id} ---`)
    await cmdInject(id)
  }
}

// 立绘补齐命令：
//   art --id <id>          给指定角色建立/补齐立绘库（先拉 Hakush JSON 取宣发字段，否则游戏资源兜底）
//   art --all-missing      扫描中心 data.json，给所有缺立绘的角色补齐（纯增量，跳过已有图的角色）
async function cmdArt () {
  const argv = process.argv.slice(2)
  const idxId = argv.indexOf('--id')
  const idArg = idxId >= 0 ? String(argv[idxId + 1]) : null
  const allMissing = argv.includes('--all-missing')
  const promoOnly = argv.includes('--promo-only')
  const native = argv.includes('--native')
  if (!idArg && !allMissing) {
    console.log('art 用法:\n  node miao-char-sync.mjs art --id <id> [--write] [--promo-only] [--native]\n  node miao-char-sync.mjs art --all-missing [--write] [--promo-only] [--native]')
    return
  }
  const central = JSON.parse(fs.readFileSync(CENTRAL, 'utf8'))

  if (idArg) {
    if (!central[idArg]) console.log(`⚠️ 中心 data.json 无 ${idArg}，仍尝试按 Hakush 抓取（目录名用 raw 的中文名）。`)
    let raw = null
    try {
      raw = await getJSON(`${HAKUSH}/character/${idArg}.json`)
    } catch (e) {
      // Hakush 已下线（2026-12 起）：不当致命错误，继续走 Ambr→yatta 链路
      console.log(`ℹ️ Hakush 不可用（${e.message}），改用中心的本地数据 + Ambr 立绘源`)
    }
    const name = zhName(raw || central[idArg] || { id: idArg })
    if (!name || name === String(idArg)) {
      console.error(`无法确定 ${idArg} 的中文名（Hakush 与中心 data.json 都没有），跳过`)
      return
    }
    await fetchCharacterArt(name, idArg, raw, { write: !dryRun, promoOnly })
    if (native) await fetchNativeAssets(name, idArg, { write: !dryRun, talentIdMap: (central[idArg] && central[idArg].talentId) || {} })
    return
  }

  // --all-missing：遍历中心条目，补齐缺失的（自定义画廊 + 可选原生面板资源）
  const entries = Object.entries(central)
  const hakushOk = await hakushReachable()
  if (!hakushOk) console.log('ℹ️ Hakush 不可用，本轮全部改走 Ambr→yatta 立绘源')
  let todo = 0
  let skipped = 0
  for (const [cid, e] of entries) {
    const name = e.name || e.abbr || ''
    if (!name) { console.log(`⚠️ 跳过 ${cid}：无角色名`); continue }
    const dir = path.join(ART_DIR, name)
    const hasArt = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /\.(png|jpe?g|webp)$/i.test(f))
    if (hasArt) { skipped++ } else { todo++ }
    console.log(`\n[${hasArt ? 'skip' : todo}] ${hasArt ? '已有自定义立绘' : '缺自定义立绘'}: ${name} (${cid})`)
    let raw = null
    try {
      raw = await getJSON(`${HAKUSH}/character/${cid}.json`)
    } catch (err) {
      // Hakush 已下线（api.hakush.in ECONNREFUSED）：降级为「本地中心数据 + Ambr 立绘源」，不再整条跳过
      if (hakushOk) {
        console.log(`  ⚠️ 跳过 ${name}：拉取 Hakush 失败 ${err.message}`)
        continue
      }
    }
    if (!hasArt) await fetchCharacterArt(name, cid, raw, { write: !dryRun, promoOnly })
    if (native) await fetchNativeAssets(name, cid, { write: !dryRun, talentIdMap: e.talentId || {} })
  }
  console.log(`\n完成：自定义立绘处理 ${todo} 个缺图角色，已跳过 ${skipped} 个已有；${native ? '原生面板资源已按角色补齐（dry-run 则仅打印）。' : ''}`)
}

const cmd = process.argv[2]
const id = process.argv[3]
try {
  if (cmd === 'inspect') cmdInspect(id)
  else if (cmd === 'inject') cmdInject(id)
  else if (cmd === 'scan') cmdScan()
  else if (cmd === 'art') cmdArt()
  else {
    console.log('用法:\n  node miao-char-sync.mjs inspect <id>\n  node miao-char-sync.mjs inject  <id> [--write]\n  node miao-char-sync.mjs scan [--write] [--range A B]\n  node miao-char-sync.mjs art --id <id> [--write] [--promo-only] [--native]\n  node miao-char-sync.mjs art --all-missing [--write] [--promo-only] [--native]')
  }
} catch (e) {
  console.error('错误:', e.message)
  process.exit(1)
}
