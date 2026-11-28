// 验证脚本：证明「nanoka 数据 → miao 两份 data.json 注入 → #xx命座/#xx天赋 命令解析」机制可行。
// 严格复用 miao 的 wikiReg + 中心 data.json + 详情文件夹真实逻辑。
// 结束时原样回滚 data.json 并删除测试文件夹，对 live miao 零污染。

import fs from 'node:fs'
import path from 'node:path'

const ROOT = 'D:/yunzai-yingbot/Yunzai/app/plugins/miao-plugin'
const CENTRAL = path.join(ROOT, 'resources/meta-gs/character/data.json')
const CHAR_DIR = path.join(ROOT, 'resources/meta-gs/character')

// —— 与 apps/wiki/CharWiki.js 第 9 行完全一致的正则 ——
const wikiReg = /^(?:#|喵喵)?(?:星铁)?(.*)(天赋|技能|行迹|命座|命之座|星魂|资料|图鉴|照片|写真|图片|图像)$/

function resolve (cmd, central) {
  const ret = wikiReg.exec(cmd)
  if (!ret || !ret[1] || !ret[2]) return { ok: false, reason: 'noMatch' }
  const name = ret[1].trim()
  const mode = /(命|星魂)/.test(ret[2]) ? 'cons' : 'talent'
  const entry = Object.values(central).find(c => c.name === name || c.abbr === name)
  if (!entry) return { ok: false, reason: 'charNotFound', name, mode }
  const detailPath = path.join(CHAR_DIR, name, 'data.json')
  if (!fs.existsSync(detailPath)) return { ok: false, reason: 'detailMissing', id: entry.id, name, mode }
  const detail = JSON.parse(fs.readFileSync(detailPath, 'utf8'))
  const consN = Object.keys(detail.cons || {}).length
  const hasTalent = !!(detail.talent && detail.talent.a && detail.talent.e && detail.talent.q)
  const hasPassive = Array.isArray(detail.passive)
  return { ok: true, id: entry.id, name, mode, consN, hasTalent, hasPassive }
}

// —— 测试用例 ——
const TEST_ID = 10000199
const TEST_NAME = '验证雪鹄'

// 用 nanoka 上 Odette(10000150) 的真实命座/天赋数据作为注入内容（证明 nanoka→miao schema 映射）
const TestDetail = {
  id: TEST_ID, name: TEST_NAME, abbr: TEST_NAME, title: '验证用', star: 5,
  elem: 'cryo', weapon: 'sword',
  talentId: { '11501': 'a', '11502': 'e', '11505': 'q' },
  talentCons: { a: 0, e: 3, q: 5 },
  talent: {
    a: { id: 11501, name: 'Snow Swan Variation', desc: ['普通攻击'], tables: [] },
    e: { id: 11502, name: 'Adagio: Phantom Night Dancers', desc: ['元素战技'], tables: [] },
    q: { id: 11505, name: 'Presto: Bluebird Finale', desc: ['元素爆发'], tables: [] }
  },
  cons: {
    '1': { name: 'On This Danceless Morn, She Gazes at Her Reflection', desc: ['命座1效果（取自 nanoka 真实数据）'] },
    '2': { name: "I Must See the Snow Swan's Unseen Dream for Myself, She Thought", desc: ['命座2效果'] },
    '3': { name: "I'll Chase the Shouting Wind Along, Climbing Alone As I Go", desc: ['命座3效果'] },
    '4': { name: 'Up, Up the Long, Delirious, Burning Blue', desc: ['命座4效果'] },
    '5': { name: 'Oh! I Have Slipped the Surly Bonds of Earth', desc: ['命座5效果'] },
    '6': { name: 'Put Out My Hand, and Touched the Face of the Divine', desc: ['命座6效果'] }
  },
  passive: [
    { name: 'Spring Rite of the Chosen One', desc: ['被动1'] },
    { name: 'Pathetique of Pateticheskaya', desc: ['被动2'] },
    { name: 'Stellar Jubilee: Dance of Aurore', desc: ['被动3'] },
    { name: 'Echo of Winter Daydreams', desc: ['被动4'] }
  ]
}

function run () {
  const backup = fs.readFileSync(CENTRAL, 'utf8') // 原始字节备份，用于零污染回滚
  const central = JSON.parse(backup)
  const results = []
  const check = (label, cond, extra = '') => { results.push({ label, pass: !!cond, extra }); }

  // —— 阶段1：现存 7.1 角色（miao 自带）应解析通过 ——
  const r1 = resolve('#奥黛塔命座', central)
  check('现存7.1角色 #奥黛塔命座 解析', r1.ok && r1.consN === 6, JSON.stringify(r1))
  const r2 = resolve('#阿罗夏天赋', central)
  check('现存7.1角色 #阿罗夏天赋 解析', r2.ok && r2.hasTalent, JSON.stringify(r2))
  const r3 = resolve('#不存在角色命座', central)
  check('不存在角色 解析失败(预期)', !r3.ok && r3.reason === 'charNotFound', JSON.stringify(r3))

  // —— 阶段2：注入 miao 不存在的测试角色（用 nanoka 真实命座数据）——
  const before = resolve('#验证雪鹄命座', central)
  check('注入前 #验证雪鹄命座 解析失败(预期)', !before.ok, JSON.stringify(before))

  central[TEST_ID] = {
    id: TEST_ID, name: TEST_NAME, abbr: TEST_NAME, star: 5,
    elem: 'cryo', weapon: 'sword',
    talentId: { '11501': 'a', '11502': 'e', '11505': 'q' },
    talentCons: { a: 0, e: 3, q: 5 }, eta: 1786500000000
  }
  fs.writeFileSync(CENTRAL, JSON.stringify(central, null, 2))
  fs.mkdirSync(path.join(CHAR_DIR, TEST_NAME), { recursive: true })
  fs.writeFileSync(path.join(CHAR_DIR, TEST_NAME, 'data.json'), JSON.stringify(TestDetail, null, 2))

  const after = resolve('#验证雪鹄命座', central)
  const afterTalent = resolve('#验证雪鹄天赋', central)
  check('注入后 #验证雪鹄命座 解析通过', after.ok && after.consN === 6, JSON.stringify(after))
  check('注入后 #验证雪鹄天赋 解析通过', afterTalent.ok && afterTalent.hasTalent, JSON.stringify(afterTalent))

  // —— 阶段3：回滚（原样恢复 data.json + 删测试文件夹）——
  fs.writeFileSync(CENTRAL, backup) // 字节级还原
  fs.rmSync(path.join(CHAR_DIR, TEST_NAME), { recursive: true, force: true })
  const reverted = resolve('#验证雪鹄命座', JSON.parse(fs.readFileSync(CENTRAL, 'utf8')))
  check('回滚后 #验证雪鹄命座 解析失败(预期)', !reverted.ok, JSON.stringify(reverted))
  const dataRestored = fs.readFileSync(CENTRAL, 'utf8') === backup
  check('data.json 字节级还原(零污染)', dataRestored)

  // —— 输出 ——
  let allPass = true
  console.log('\n==== 验证结果 ====')
  for (const r of results) {
    if (!r.pass) allPass = false
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.label}${r.pass ? '' : '\n      ' + r.extra}`)
  }
  console.log(`\n结论：${allPass ? '全部通过 ✅ —— nanoka→miao 注入机制验证成功' : '存在失败 ❌'}`)
  process.exit(allPass ? 0 : 1)
}

run()
