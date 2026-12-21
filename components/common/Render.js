import { Cfg } from '#miao'
import { miaoPath } from '#miao.path'

const Render = {
  async render (path, params, cfg) {
    let { e } = cfg
    if (!e.runtime) {
      console.log('未找到e.runtime，请升级至最新版Yunzai')
    }
    return e.runtime.render(cfg.plugin || 'miao-plugin', path, params, {
      retType: cfg.retType || (cfg.retMsgId ? 'msgId' : 'default'),
      beforeRender ({ data }) {
        let resPath = data.pluResPath
        const layoutPath = miaoPath + '/resources/common/layout/'
        // 图片地址：带协议（如file://）的绝对地址原样使用，其余拼接resources目录前缀
        const _imgUrl = (img = '') => (/^[a-z][a-z0-9+.-]*:/i.test(img) ? img : `${resPath}${img}`)
        return {
          _miao_path: resPath,
          ...data,
          _res_path: resPath,
          _imgUrl,
          _layout_path: layoutPath,
          _tpl_path: miaoPath + '/resources/common/tpl/',
          defaultLayout: layoutPath + 'default.html',
          elemLayout: layoutPath + 'elem.html',
          sys: {
            scale: Cfg.scale(cfg.scale || 1)
          },
          // 透传截图参数给 puppeteer 渲染器（不传则保持渲染器默认：jpeg q90 / 1280×1080 viewport）
          ...(cfg.viewport ? { viewport: cfg.viewport } : {}),
          ...(cfg.imgType ? { imgType: cfg.imgType } : {}),
          ...(cfg.quality ? { quality: cfg.quality } : {}),
          copyright: 'Created By <span class="version">Lumina</span>'
        }
      }
    })
  }
}

export default Render
