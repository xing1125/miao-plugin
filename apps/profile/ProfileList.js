import lodash from 'lodash'
import { getTargetUid } from './ProfileCommon.js'
import { Common, Data } from '#miao'
import { Button, ProfileRank, Player, Character } from '#miao.models'

// 2026-12-01 多人多群调度：面板更新全局串行队列，相邻两次任务起始间隔 ≥15s。
// 目的：多个用户/群背靠背触发 #米游社更新面板 时直打米游社 API（单次 7~10s），
// 容易触发风控（1034/验码）。排队者在入队时立刻收到预计等待提示。
const REFRESH_GAP_MS = 15000
const REFRESH_QUEUE_MAX = 10
const refreshQueue = {
  chain: Promise.resolve(),
  lastStart: 0,
  pending: 0, // 含正在执行的 1 个
}

/**
 * 面板更新调度入口：入队 → 等待轮次 → 执行 doRefresh。
 * 排队期间用户会先收到一条排队提示；同一用户重复排队不去重（各自跑各自的面板）。
 */
async function scheduleRefresh (e, fromMys = false) {
  const others = refreshQueue.pending
  if (others >= REFRESH_QUEUE_MAX) {
    e._isReplyed || e.reply('当前面板更新排队较多，请一分钟后再试~')
    e._isReplyed = true
    return true
  }
  const estimateMs = Math.max(0, refreshQueue.lastStart + REFRESH_GAP_MS - Date.now())
    + Math.max(0, others - 1) * REFRESH_GAP_MS
  if (estimateMs > 3000) {
    e.reply(`面板更新排队中：前面还有 ${others} 个，预计等待约 ${Math.ceil(estimateMs / 1000)} 秒（多人使用会依次间隔 15 秒，防止米游社风控）`)
  }

  refreshQueue.pending++
  const task = refreshQueue.chain.then(async () => {
    const wait = Math.max(0, refreshQueue.lastStart + REFRESH_GAP_MS - Date.now())
    if (wait > 0) {
      await new Promise(resolve => setTimeout(resolve, wait))
    }
    refreshQueue.lastStart = Date.now()
    try {
      return await ProfileList.doRefresh(e, fromMys)
    } finally {
      refreshQueue.pending--
    }
  })
  // 任务失败不能毒化队列：吞掉异常保持链路 resolved，让后续排队继续跑
  refreshQueue.chain = task.catch((err) => {
    logger?.warn?.(`[miao][面板更新调度] 任务异常：${err?.message || err}`)
    return false
  })
  return await task
}

const ProfileList = {
  // 2026-12-02 修复：scheduleRefresh 此前为模块级函数，未挂到对象上，
  // 导致 ProfileList.refresh/refreshMys 及 Lotus 桥接调用报
  // "ProfileList.scheduleRefresh is not a function"
  scheduleRefresh,

  /**
   * 实际的刷新面板逻辑
   * @param e
   * @param fromMys
   * @returns {Promise<boolean|*>}
   */
  async doRefresh (e, fromMys = false) {
    let uid = await getTargetUid(e)
    if (!uid) {
      e._replyNeedUid || e.reply(['请先发送【#绑定+你的UID】来绑定查询目标\n星铁请使用【#星铁绑定+UID】', new Button(e).bindUid()])
      return true
    }

    // 数据更新
    let player = Player.create(e)
    // 每次刷新前清掉上一轮的 CK 失效标记（同一个 e 可能被连续复用）
    e._mysCkInvalid = 0
    await player.refreshProfile(2, fromMys)    

    if (!player?._update?.length) {
      // 2026-12-04：CK 失效与「橱窗没开」原来共用同一句提示。
      // mysInfo.checkCode 现在会在「Please login」时给 e 打标，这里据此分开归因。
      if (e._mysCkInvalid) {
        e._isReplyed || e.reply(`UID:${e._mysCkInvalid} 的米游社 CK 已失效（米游社返回 Please login），面板更新会一直失败。\n先发【#扫码登录】重新绑定，或发【#刷新ck】续期后再试。`)
        e._isReplyed = true
      } else {
        e._isReplyed || e.reply(['获取角色面板数据失败，请确认角色已在游戏内橱窗展示，并开放了查看详情。设置完毕后请5分钟后再进行请求~', new Button(e).profileList(uid)])
        e._isReplyed = true
      }
    } else {
      let ret = {}
      lodash.forEach(player._update, (id) => {
        let char = Character.get(id)
        if (char) {
          ret[char.name] = true
        }
      })
      if (lodash.isEmpty(ret)) {
        e._isReplyed || e.reply(['获取角色面板数据失败，未能请求到角色数据。请确认角色已在游戏内橱窗展示，并开放了查看详情。设置完毕后请5分钟后再进行请求~', new Button(e).profileList(uid)])
        e._isReplyed = true
      } else {
        e.newChar = ret
        e.isNewCharFromMys = fromMys
        return await ProfileList.render(e)
      }
    }
    return true
  },

  /**
   * 刷新面板
   * @param e
   * @returns {Promise<boolean|*>}
   */
  async refresh (e) {
    return await ProfileList.scheduleRefresh(e, false)
  },

  /**
   * 米游社刷新面板
   * @param e
   * @returns {Promise<boolean|*>}
   */
  async refreshMys (e) {
    return await ProfileList.scheduleRefresh(e, true)
  },

  /**
   * 渲染面板
   * @param e
   * @returns {Promise<boolean|*>}
   */

  async render (e) {
    let uid = await getTargetUid(e)
    if (!uid) {
      e._replyNeedUid || e.reply(['请先发送【#绑定+你的UID】来绑定查询目标\n星铁请使用【#星铁绑定+UID】', new Button(e).bindUid()])
      return true
    }

    let isSelfUid = false
    if (e.runtime && e.runtime?.user) {
      let uids = []
      let user = e.runtime.user
      if (typeof user.getCkUidList === 'function') {
        uids = user.getCkUidList(e.game).map(i => i.uid) || []
      } else {
        uids = user.ckUids || []
      }
      isSelfUid = uids.some(ds => ds === uid + '')
    }
    let rank = false

    let hasNew = false
    let newCount = 0

    let chars = []
    let msg = ''
    let newChar = {}
    if (e.newChar) {
      msg = '获取角色面板数据成功'
      newChar = e.newChar
    }
    const cfg = await Data.importCfg('cfg')
    // 获取面板数据
    let player = Player.create(e)
    let servName = e.isNewCharFromMys ? '米游社' : Player.getProfileServName(uid, player.game)
    if (!player.hasProfile) {
      await player.refresh({ profile: true })
    }
    if (!player.hasProfile) {
      e.reply([`本地暂无uid${uid}[${player.game}]的面板数据...`, new Button(e).profileList(uid)])
      return true
    }
    let profiles = player.getProfiles()

    // 检测标志位
    let qq = (e.at && !e.atBot) ? e.at : e.user_id
    await ProfileRank.setUidInfo({ uid, profiles, qq, uidType: isSelfUid ? 'ck' : 'bind' })

    let groupId = e.group_id
    if (groupId) {
      rank = await ProfileRank.create({ groupId, uid, qq: e.user_id })
    }
    const rankCfg = await ProfileRank.getGroupCfg(groupId)
    const groupRank = rank && (cfg?.diyCfg?.groupRank || false) && rankCfg.status !== 1
    for (let id in profiles) {
      let profile = profiles[id]
      let char = profile.char
      let tmp = char.getData('id,face,name,abbr,element,star')
      if (char.displayName !== char.name) {
        tmp.name = char.displayName
        tmp.abbr = char.displayName
      }
      let imgs = char.getImgs(profile.costume)
      tmp.face = imgs.qFace || imgs.face
      tmp.level = profile.level || 1
      tmp.cons = profile.cons
      tmp.exCons = profile.exCons
      tmp.isNew = 0
      if (newChar[char.name]) {
        tmp.isNew = 1
        newCount++
      }
      if (rank) {
        tmp.groupRank = await rank.getRank(profile, !!tmp.isNew)
      }
      chars.push(tmp)
    }

    // mys 更新不是通过橱窗展柜，可能突破此限制
    // if (newCount > 0) {
    //   hasNew = newCount <= 12
    // }
    hasNew = newCount > 0

    chars = lodash.sortBy(chars, ['isNew', 'star', 'level', 'id'])
    chars = chars.reverse()

    player.save()
    // 渲染图像
    const img = await Common.render('character/profile-list', {
      save_id: uid,
      uid,
      chars,
      servName,
      hasNew,
      msg,
      groupRank,
      updateTime: player.getUpdateTime(),
      allowRank: rank && rank.allowRank,
      rankCfg,
      elem: player.isGs ? 'hydro' : 'sr'
    }, { e, scale: 1.6, retType: 'base64' })
    if (!img) {
      return e.reply('面板图片生成失败，请稍后重试...')
    }
    return e.reply([img, new Button(e).profileList(uid, newChar)])
  },

  /**
   * 删除面板数据
   * @param e
   * @returns {Promise<boolean>}
   */
  async del (e) {
    let ret = /^#(星铁)?(删除全部面板|删除面板|删除面板数据)\s*(\d{9,10})?$/.exec(e.msg)
    let uid = await getTargetUid(e)
    if (!uid) {
      return true
    }
    let targetUid = ret[3]

    let user = e?.runtime?.user || {}
    if (!user.hasCk && !e.isMaster) {
      e.reply('为确保数据安全，目前仅允许绑定CK用户删除自己UID的面板数据，请联系Bot主人删除...')
      return true
    }

    if (!targetUid) {
      e.reply([`你确认要删除面板数据吗？ 请回复 #删除面板${uid} 以删除面板数据`, new Button(e).profileList(uid)])
      return true
    }

    const game = /星铁/.test(e.msg) ? 'sr' : 'gs'
    let uidList = user?.getCkUidList(game)
    let ckUids = (lodash.map(uidList, (ds) => ds.uid) || []).join(',').split(',')
    if (!ckUids.includes(targetUid) && !e.isMaster) {
      e.reply([`仅允许删除自己的UID数据[${ckUids.join(',')}]`, new Button(e).profileList(uid)])
      return true
    }

    Player.delByUid(targetUid, game)
    e.reply([`UID${targetUid}的本地数据已删除，排名数据已清除...`, new Button(e).profileList(uid)])
    return true
  },

  async reload (e) {
    let uid = await getTargetUid(e)
    if (!uid) {
      return true
    }
    let player = Player.create(e)
    player.reload()
    return ProfileList.render(e)
  }
}
export default ProfileList
