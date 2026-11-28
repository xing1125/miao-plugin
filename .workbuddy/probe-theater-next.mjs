/**
 * 剧诗「下一期」数据抓取验证脚本
 *
 * 用途：从公开游戏数据镜像（DimbreathBot/AnimeGameData）拉取幻想真境剧诗配置表，
 *      组装出「下一期」的期数 / 起止时间 / 角色池（开幕 + 特邀），角色名用 miao 本地
 *      resources/meta-gs/character/data.json 映射，不依赖 TextMap。
 *
 * 运行：node .workbuddy/probe-theater-next.mjs [scheduleId]
 *      不传 scheduleId 时，自动取「start > 现在」的最近一期。
 *
 * 输出：.workbuddy/theater-next-<id>.json
 */
import https from 'node:https'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'DimbreathBot/AnimeGameData'
const BRANCH = 'main'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// 表字段在不同版本可能被混淆改名，这里集中管理，改动只需改这一处
const FIELD = {
  schedule: {
    id: 'scheduleId',
    start: 'beginTimeStr',
    end: 'IENPIBICGCC', // 旧版为 NCDJOKEHKLG
    avatarConfigId: 'avatarConfigId',
    levels: 'LNCBPPGCCOA', // 关卡（幕）id 列表 → RoleCombatLevelExcelConfigData.id
    trialAvatars: 'IEHOEMEHHAB' // 开幕角色的试玩 id（1054xxx）
  },
  avatarConfig: {
    id: 'avatarConfigId',
    open: 'FKFHFHFGMEM', // 开幕角色 avatarId x4
    guest: 'MFNFDFPOAMC', // 特邀角色 avatarId x6
    extra: 'GCLLBFHCLFK', // 待确认（6 项，疑为试玩/展示用 id）
    flags: 'FMNCKJDCADH' // 待确认（4 项，含 0 填充，疑为元素/圣牌）
  },
  level: {
    id: 'id',
    bossTitleHash: 'bossTitleTextMapHash',
    bossDescHash: 'bossDescTextMapHash',
    monsterPreviewId: 'monsterPreviewId',
    tag: 'tag'
  }
}

const [scheduleIdArg] = process.argv.slice(2)

function request (url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'miao-theater-probe', Accept: 'application/vnd.github+json' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error(`${res.statusCode} ${url}`))
      }
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    }).on('error', reject)
  })
}

async function fetchTable (name) {
  const url = `https://api.github.com/repos/${REPO}/contents/ExcelBinOutput/${name}.json?ref=${BRANCH}`
  const ret = JSON.parse(await request(url))
  if (!ret.content) throw new Error(`拉取 ${name} 失败：${JSON.stringify(ret).slice(0, 120)}`)
  return JSON.parse(Buffer.from(ret.content, 'base64').toString('utf8'))
}

function loadLocalCharacters () {
  const file = path.join(ROOT, 'resources/meta-gs/character/data.json')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function pickNext (schedules) {
  if (scheduleIdArg) {
    const hit = schedules.find(s => String(s[FIELD.schedule.id]) === String(scheduleIdArg))
    if (!hit) throw new Error(`未找到 scheduleId=${scheduleIdArg}`)
    return hit
  }
  const now = Date.now()
  // 排除 2099 等占位条目
  const future = schedules
    .filter(s => /^20\d\d-/.test(s[FIELD.schedule.start] || ''))
    .filter(s => new Date(s[FIELD.schedule.start].replace(' ', 'T') + '+08:00').getTime() > now)
    .sort((a, b) => a[FIELD.schedule.start].localeCompare(b[FIELD.schedule.start]))
  if (!future.length) throw new Error('没有任何未来期，数据源可能过期')
  return future[0]
}

function describeAvatar (id, local) {
  const c = local[String(id)]
  if (!c) return { id, name: `未知(${id})`, star: 0, elem: '', missing: true }
  // 头像交给 miao 的 CharImg 体系渲染（resources/meta-gs/character/<name>/），这里只给 id
  return { id, name: c.name, star: c.star, elem: c.elem, weapon: c.weapon }
}

async function main () {
  console.log('拉取剧诗配置表...')
  const [schedules, avatarConfigs, levels] = await Promise.all([
    fetchTable('RoleCombatScheduleExcelConfigData'),
    fetchTable('RoleCombatAvatarConfigExcelConfigData'),
    fetchTable('RoleCombatLevelExcelConfigData')
  ])
  const local = loadLocalCharacters()
  const sched = pickNext(schedules)
  const ac = avatarConfigs.find(x => x[FIELD.avatarConfig.id] === sched[FIELD.schedule.avatarConfigId])
  if (!ac) throw new Error(`avatarConfigId=${sched[FIELD.schedule.avatarConfigId]} 不存在`)

  const levelMap = new Map(levels.map(x => [x[FIELD.level.id], x]))
  const levelIds = sched[FIELD.schedule.levels] || []

  const result = {
    game: 'gs',
    mode: 'theater',
    scheduleId: sched[FIELD.schedule.id],
    start: sched[FIELD.schedule.start],
    end: sched[FIELD.schedule.end],
    avatarConfigId: ac[FIELD.avatarConfig.id],
    openAvatars: ac[FIELD.avatarConfig.open].map(id => describeAvatar(id, local)),
    guestAvatars: ac[FIELD.avatarConfig.guest].map(id => describeAvatar(id, local)),
    trialAvatarIds: sched[FIELD.schedule.trialAvatars],
    stages: levelIds.map(id => {
      const l = levelMap.get(id) || {}
      return {
        levelId: id,
        tag: l[FIELD.level.tag],
        monsterPreviewId: l[FIELD.level.monsterPreviewId],
        bossTitleHash: l[FIELD.level.bossTitleHash],
        bossDescHash: l[FIELD.level.bossDescHash]
      }
    }),
    unresolved: {
      avatarConfigExtra: ac[FIELD.avatarConfig.extra],
      avatarConfigFlags: ac[FIELD.avatarConfig.flags],
      note: 'bossTitleHash 无法用 TextMap 解出（字段被混淆），每幕敌人名需另建 levelId→敌人 映射'
    },
    source: `https://github.com/${REPO} (${BRANCH})`,
    generatedAt: new Date().toISOString()
  }

  const out = path.join(ROOT, '.workbuddy', `theater-next-${result.scheduleId}.json`)
  fs.writeFileSync(out, JSON.stringify(result, null, 2), 'utf8')

  console.log(`\n第 ${result.scheduleId} 期  ${result.start} ~ ${result.end}`)
  console.log('开幕角色：' + result.openAvatars.map(a => `${a.name}(${a.star}★/${a.elem})`).join('  '))
  console.log('特邀角色：' + result.guestAvatars.map(a => `${a.name}(${a.star}★/${a.elem})`).join('  '))
  console.log('关卡数：' + result.stages.length + '  levelIds=' + levelIds.join(','))
  console.log('已写出：' + out)
}

main().catch(e => {
  console.error('失败：' + e.message)
  process.exit(1)
})
