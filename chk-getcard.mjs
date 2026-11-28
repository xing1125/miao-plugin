try {
  const M = await import('./apps/profile/ProfileDetail.js')
  const ProfileDetail = M.default
  console.log('default typeof=', typeof ProfileDetail)
  console.log('static getCardData=', typeof ProfileDetail.getCardData)
  console.log('proto getCardData=', typeof (ProfileDetail.prototype && ProfileDetail.prototype.getCardData))
} catch (e) {
  console.log('IMPORT_FAIL:', (e && e.message) || e)
}
