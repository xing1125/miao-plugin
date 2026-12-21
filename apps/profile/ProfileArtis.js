/*
* 角色圣遗物评分详情
*
* */
import lodash from 'lodash'
import { Cfg, Common, Format, Meta } from '#miao'
import { getTargetUid, profileHelp, getProfileRefresh } from './ProfileCommon.js'
import { Artifact, Button, Character, Player } from '#miao.models'
import ArtisMarkCfg from '../../models/artis/ArtisMarkCfg.js'

/*
* 角色圣遗物面板
* */
export async function profileArtis (e) {
  let { uid, avatar } = e
  let profile = e._profile || await getProfileRefresh(e, avatar)
  if (!profile) {
    return true
  }
  if (!profile.hasArtis()) {
    e.reply('未能获得圣遗物详情，请重新获取面板信息后查看')
    return true
  }
  let char = profile.char
  let { game } = char
  let charCfg = ArtisMarkCfg.getCfg(profile)

  let { attrMap } = Meta.getMeta(game, 'arti')

  let artisDetail = profile.getArtisMark()
  let artisKeyTitle = Artifact.getArtisKeyTitle(game)

  // 头部信息条数据（与 profile-detail-wave 看板同一套：元素图标/颜色/武器类型/游戏徽章）
  const isGs = game === 'gs'
  const ELEM_META = {
    pyro: { c: '#FF6B3D', s: '<path d="M12 2.5C12 2.5 6.5 8.5 6.5 13a5.5 5.5 0 0 0 11 0c0-2-1-3.8-2-5.5 0 1.8-1.8 2.8-1.8 2.8s.8-4.3-1.7-8.3z"/>' },
    hydro: { c: '#33A1FF', s: '<path d="M12 3C12 3 5.5 10.5 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10.5 12 3 12 3z"/>' },
    anemo: { c: '#5FE3C4', s: '<path d="M12 3.5c4.2 0 7.5 3.3 7.5 7.5 0 1-1 2-2 2-1 0-2-1-2-2 0-2-1.7-3-3-3-3 0-5 2-5 5 0 3 2 5 5 5 1 0 2-1 2-2 0-1-1-2-2-2-2 0-3 1-3 3 0 4.2 3.3 7.5 7.5 7.5 5 0 9-4 9-9C21 7.7 17 3.5 12 3.5z"/>' },
    electro: { c: '#C77DFF', s: '<path d="M12 2l7.5 7.5L12 12l4.5 4.5L12 22l-7.5-7.5L12 12 7.5 7.5z"/><path d="M12 6.5l2.8 3-2.8 1.4L9.2 9.5z"/>' },
    dendro: { c: '#4FD66B', s: '<path d="M12 12c0-4.2-3-6.2-6.2-6.2 0 3.2 2 6.2 6.2 6.2zm0 0c0 4.2 3 6.2 6.2 6.2 0-3.2-2-6.2-6.2-6.2zm0 0c4.2 0 6.2 3 6.2 6.2 0-3.2-2-6.2-6.2-6.2zm0 0c-4.2 0-6.2-3-6.2-6.2 0 3.2 2 6.2 6.2 6.2z"/>' },
    cryo: { c: '#7FD8FF', s: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17"/></g>' },
    geo: { c: '#E6B23C', s: '<path d="M12 2l7 7-7 13L5 9z"/><path d="M5 9h14M12 2v20" fill="none" stroke="rgba(0,0,0,.22)" stroke-width="1"/>' },
    fire: { c: '#FF7A33', s: '<path d="M12 2.5C12 2.5 6.5 8.5 6.5 13a5.5 5.5 0 0 0 11 0c0-2-1-3.8-2-5.5 0 1.8-1.8 2.8-1.8 2.8s.8-4.3-1.7-8.3z"/>' },
    ice: { c: '#4FDDEE', s: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17"/></g>' },
    wind: { c: '#5FE3C4', s: '<path d="M12 3.5c4.2 0 7.5 3.3 7.5 7.5 0 1-1 2-2 2-1 0-2-1-2-2 0-2-1.7-3-3-3-3 0-5 2-5 5 0 3 2 5 5 5 1 0 2-1 2-2 0-1-1-2-2-2-2 0-3 1-3 3 0 4.2 3.3 7.5 7.5 7.5 5 0 9-4 9-9C21 7.7 17 3.5 12 3.5z"/>' },
    lightning: { c: '#FFD23F', s: '<path d="M13 2L5 13h5l-2 9 9-12h-5z"/>' },
    elec: { c: '#FFD23F', s: '<path d="M13 2L5 13h5l-2 9 9-12h-5z"/>' },
    quantum: { c: '#B98CFF', s: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3"/>' },
    imaginary: { c: '#FF6BD0', s: '<path d="M12 3l9 9-9 9-9-9z"/><circle cx="12" cy="12" r="3.4"/>' },
    physical: { c: '#CFD8E2', s: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>' },
    phy: { c: '#CFD8E2', s: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>' }
  }
  const SR_ELEM = { fire: '火', ice: '冰', wind: '风', lightning: '雷', quantum: '量子', imaginary: '虚数', physical: '物理' }
  const em = ELEM_META[char.elem] || { c: '#9FB2C8', s: '<circle cx="12" cy="12" r="7"/>' }
  const elemIcon = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="currentColor" style="color:${em.c}">${em.s}</svg>`
  const elemLabel = char?.elem
    ? (isGs ? Format.elemName(char.elem) + '元素' : (SR_ELEM[char.elem] || char.elem) + '属性')
    : ''
  // 评分总览数据（与看板同款评分环：按平均分/60 换算进度，MAX/ACE 走红系）
  const relicCount = isGs ? 5 : 6
  const GRADE_HEX = { MAX: '#FF4D4F', ACE: '#FF3B30', SSS: '#62B4E8', SS: '#62D0B0', S: '#4BCB9A' }
  const gradeColor = GRADE_HEX[artisDetail.markClass] || '#8FA3BC'
  const gradeCls = artisDetail.markClass === 'MAX' ? 'wv-grade-MAX' : (artisDetail.markClass === 'ACE' ? 'wv-grade-ACE' : '')
  const avgMark = (artisDetail._mark || 0) / relicCount
  const scorePct = Math.max(0, Math.min(100, Math.round(avgMark / 60 * 100)))
  const ringStops = artisDetail.markClass === 'MAX'
    ? ['#FFB0A8', '#FF5B5B', '#D42E23']
    : (artisDetail.markClass === 'ACE' ? ['#FF6A5E', '#E8362B', '#8E1F18'] : ['#9C7BE0', '#C4A2FF', '#E9CF8E'])

  // 渲染图像
  return e.reply([await Common.render('character/artis-mark', {
    uid,
    elem: char.elem,
    isGs,
    relicCount,
    gradeColor,
    gradeCls,
    avgMark,
    scorePct,
    ringStops,
    elemColor: em.c,
    elemIcon,
    elemLabel,
    wpnIcon: isGs && profile.imgs?.a ? profile.imgs.a : '',
    wpnName: char?.weaponTypeName || '',
    gameLogo: isGs ? '/common/cont/game-gs.webp' : '/common/cont/game-sr.webp',
    splash: profile.costumeSplash,
    imgs: profile.imgs,
    data: profile,
    costume: profile.costume ? '2' : '',
    artisDetail,
    artisKeyTitle,
    attrMap,
    charCfg,
    game,
    changeProfile: e._profileMsg
  }, { e, scale: 2.4, quality: 96, retType: 'base64' }), new Button(e).profile(char, uid)])
}

/*
* 圣遗物列表
* */
export async function profileArtisList (e) {
  let game = /星铁|遗器/.test(e.msg) ? 'sr' : 'gs'
  e.isSr = game === 'sr'

  let uid = await getTargetUid(e)
  if (!uid) {
    return true
  }

  let artis = []
  let player = Player.create(uid, game)
  player.forEachAvatar((avatar) => {
    let profile = avatar.getProfile()
    if (!profile) {
      return true
    }
    let name = profile.name
    let char = Character.get(name, game)
    if (!profile.hasData || !profile.hasArtis()) {
      return true
    }
    let profileArtis = profile.getArtisMark()
    lodash.forEach(profileArtis.artis, (arti, idx) => {
      arti.charWeight = profileArtis.charWeight
      arti.idx = idx
      arti.avatar = name
      arti.side = char.side
      artis.push(arti)
    })
  })

  if (artis.length === 0) {
    let artisName = game === 'gs' ? '圣遗物' : '遗器'
    e.reply(`请先获取角色面板数据后再查看${artisName}列表...`)
    await profileHelp(e)
    return true
  }

  // 过滤主词条命中唯一有效属性且副词条全废的圣遗物/遗器
  artis = filterSingleEffArtis(artis)

  artis = lodash.sortBy(artis, '_mark')
  artis = artis.reverse()
  let number = Cfg.get('artisNumber', 28)
  artis = artis.slice(0, `${number}`)
  let artisKeyTitle = Artifact.getArtisKeyTitle(game)

  // 渲染图像
  return await Common.render('character/artis-list', {
    save_id: uid,
    uid,
    artis,
    artisKeyTitle
  }, { e, scale: 1.4 })
}

/**
 * 过滤主词条命中唯一有效属性且副词条全废的圣遗物/遗器
 * @param {Array} artis 圣遗物列表（每项含 main.key, attrs[].key, charWeight, idx）
 * @returns {Array} 过滤后的列表
 */
function filterSingleEffArtis (artis) {
  return artis.filter(arti => {
    // 仅过滤主词条非固定圣遗物/遗器
    if (arti.idx != null && arti.idx < 2) return true

    let keys = Object.keys(arti.charWeight || {}).filter(k => arti.charWeight[k] > 0)
    if (keys.length === 0) return true

    let count = 0
    let mainEff = arti.main && keys.includes(arti.main.key)
    if (mainEff) count++
    if (arti.attrs) {
      arti.attrs.forEach(attr => {
        if (keys.includes(attr.key)) count++
      })
    }

    if (mainEff && count === 1) return false
    return true
  })
}
