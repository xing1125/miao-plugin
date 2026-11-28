import { Cfg, Common, Data, Version } from '#miao'
import fs from 'node:fs'
import lodash from 'lodash'
import HelpTheme from './HelpTheme.js'
import { miaoPath } from '#miao.path'

const helpPath = `${miaoPath}/resources/help`

const Help = {
  async render (e) {
    if (!/喵喵/.test(e.msg) && !Cfg.get('help', false)) {
      return false
    }

    let custom = {}
    let help = {}
    if (fs.existsSync(`${helpPath}/help-cfg.js`)) {
      console.log('miao-plugin: 检测到存在help-cfg.js配置\n建议将help-cfg.js移为config/help.js或重新复制config/help_default.js进行配置~')
      help = await import(`file://${helpPath}/help-cfg.js?version=${new Date().getTime()}`)
    } else if (fs.existsSync(`${helpPath}/help-list.js`)) {
      console.log('miao-plugin: 检测到存在help-list.js配置，建议将help-list.js移为config/help.js或重新复制config/help_default.js进行配置~')
      help = await import(`file://${helpPath}/help-list.js?version=${new Date().getTime()}`)
    }

    let { diyCfg, sysCfg } = await Data.importCfg('help')

    // 兼容一下旧字段
    if (lodash.isArray(help.helpCfg)) {
      custom = {
        helpList: help.helpCfg,
        helpCfg: {}
      }
    } else {
      custom = help
    }

    let helpConfig = lodash.defaults(diyCfg.helpCfg || {}, custom.helpCfg, sysCfg.helpCfg)
    let helpList = diyCfg.helpList || custom.helpList || sysCfg.helpList

    let helpGroup = []

    lodash.forEach(helpList, (group) => {
      if (group.auth && group.auth === 'master' && !e.isMaster) {
        return true
      }

      lodash.forEach(group.list, (help) => {
        let icon = help.icon * 1
        if (icon) {
          let x = (icon - 1) % 10
          let y = (icon - x - 1) / 10
          help.css = `background-position:-${x * 50}px -${y * 50}px`
        } else if (typeof help.icon === 'string' && /^[a-z0-9_-]+$/i.test(help.icon)) {
          // 插件自带命名图标（如意识纪元 yijing-icons/<name>.png）。
          // {{_res_path}} 由 help/index.html 遍历 helpGroup[].list[].css 替换为绝对资源路径
          // （渲染 HTML 落在 temp 目录，file:// 下相对路径会 404，必须用 pluResPath 绝对地址）
          help.css = `background:url({{_res_path}}/help/yijing-icons/${help.icon}.png) center/contain no-repeat`
        } else {
          help.css = 'display:none'
        }
      })

      helpGroup.push(group)
    })
    let themeData = await HelpTheme.getThemeData(diyCfg.helpCfg || {}, sysCfg.helpCfg || {})
    return await Common.render('help/index', {
      helpCfg: helpConfig,
      helpGroup,
      ...themeData,
      element: 'default',
      bodyClass: 'help-page'
    }, { e, scale: 1.2 })
  },

  async version (e) {
    return await Common.render('help/version-info', {
      currentVersion: Version.version,
      changelogs: Version.changelogs,
      elem: 'cryo',
      bodyClass: 'help-page'
    }, { e, scale: 1.2 })
  }
}
export default Help
