// 验证排行头像 URL 过滤逻辑（对应 apps/profile/ProfileRank.js 的修复）
const re = /^(https?:\/\/|data:image\/|file:\/\/)/i

const cases = [
  'null',
  'undefined',
  '   ',
  null,
  undefined,
  0,
  {},
  'https://q1.qlogo.cn/g?b=qq&s=0&nk=10000',
  'http://x.com/a.png',
  'data:image/png;base64,AAA',
  'wxfile://abc',
  '  https://wx.qlogo.cn/mmhead/abc/0  '
]

for (const c of cases) {
  let img = c
  let out = null
  if (typeof img === 'string') {
    img = img.trim()
    if (re.test(img)) out = img
  }
  const label = c === undefined ? 'undefined(值)' : JSON.stringify(c)
  console.log(
    label.padEnd(45),
    '->',
    out ? `采用 qqFace: ${out}` : '过滤 → 回退角色立绘 face.webp'
  )
}
