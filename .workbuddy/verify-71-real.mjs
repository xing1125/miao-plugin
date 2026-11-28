// 聚焦验证：用真正的 7.1 新角色（薇斯纳 / 沃雅妮莎）确认 miao 解析机制
import fs from 'node:fs'
import path from 'node:path'

const ROOT = 'D:/yunzai-yingbot/Yunzai/app/plugins/miao-plugin'
const CENTRAL = path.join(ROOT, 'resources/meta-gs/character/data.json')
const CHAR_DIR = path.join(ROOT, 'resources/meta-gs/character')
const wikiReg = /^(?:#|喵喵)?(?:星铁)?(.*)(天赋|技能|行迹|命座|命之座|星魂|资料|图鉴|照片|写真|图片|图像)$/

function resolve (cmd, central) {
  const ret = wikiReg.exec(cmd)
  if (!ret || !ret[1] || !ret[2]) return { ok: false, reason: 'noMatch' }
  const name = ret[1].trim()
  const mode = /(命|星魂)/.test(ret[2]) ? 'cons' : 'talent'
  const entry = Object.values(central).find(c => c.name === name || c.abbr === name)
  if (!entry) return { ok: false, reason: 'charNotFound', name, mode }
  const detailPath = path.join(CHAR_DIR, entry.name, 'data.json') // 真实 miao 用规范名取详情，而非敲的缩写
  if (!fs.existsSync(detailPath)) return { ok: false, reason: 'detailMissing', id: entry.id, name, mode }
  const detail = JSON.parse(fs.readFileSync(detailPath, 'utf8'))
  return {
    ok: true, id: entry.id, name, mode,
    consN: Object.keys(detail.cons || {}).length,
    hasTalent: !!(detail.talent && detail.talent.a && detail.talent.e && detail.talent.q),
    hasPassive: Array.isArray(detail.passive),
    title: detail.title, elem: detail.elem, weapon: detail.weapon, star: detail.star
  }
}

const central = JSON.parse(fs.readFileSync(CENTRAL, 'utf8'))
const cases = ['#薇斯纳命座', '#薇斯纳天赋', '#沃雅妮莎命座', '#沃雅妮莎天赋', '#妮莎命座'] // 妮莎=沃雅妮莎 abbr
const results = []
for (const cmd of cases) {
  const r = resolve(cmd, central)
  results.push({ cmd, r })
  const expect = r.ok && (cmd.includes('命座') ? r.consN === 6 : r.hasTalent)
  console.log(`${expect ? 'PASS' : 'FAIL'}  ${cmd}  ->  ${JSON.stringify(r)}`)
}
const allPass = results.every(({ cmd, r }) => r.ok && (cmd.includes('命座') ? r.consN === 6 : r.hasTalent))
console.log(`\n结论：${allPass ? '全部通过 ✅ —— 真·7.1 角色(薇斯纳/沃雅妮莎)命座/天赋解析正常' : '存在失败 ❌'}`)
process.exit(allPass ? 0 : 1)
