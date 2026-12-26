const feedback = require('../../utils/feedback')
const request = require('../../utils/request')
const auth = require('../../utils/auth')
const format = require('../../utils/format')
const theme = require('../../utils/theme')
const share = require('../../utils/share')
const labels = { UPCOMING: '即将开始', ACTIVE: '立即抢购', SOLD_OUT: '已抢完', ENDED: '已结束', DISABLED: '暂不可用' }
Page({
  data: { ...theme.pageData(), loading: true, error: '', rows: [] },
  onLoad(options = {}) { theme.apply(this); this.activityId = format.identifier(options.id); this.load() },
  onShow() { this.hidden = false; share.prepare(this); if ((this.loadedOnce || this.reloadNeeded) && !this.fetching) { this.reloadNeeded = false; return this.load() } },
  onHide() { this.cancelRefresh(); this.hidden = true; this.reloadNeeded = true; this.fetching = false; this.version = (this.version || 0) + 1; share.hide(this) },
  onUnload() { this.onHide() },
  onShareAppMessage() { return share.message(this, this.activityId ? `/pages/campaign/index?id=${encodeURIComponent(this.activityId)}` : '/pages/campaign/index', '商城限时活动') },
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()) },
  cancelRefresh() {
    if (this.refreshTimer != null) clearTimeout(this.refreshTimer)
    this.refreshTimer = null
  },
  async load() {
    if (this.fetching) return
    this.cancelRefresh()
    this.fetching = true
    const version = this.version = (this.version || 0) + 1
    const current = () => !this.hidden && version === this.version
    feedback.update(this, { loading: true, error: '' })
    try {
      const result = await request({ url: '/shop/flash-sales' })
      if (!current()) return
      const quantities = new Map(this.data.rows.map(row => [row.id, row.quantity]))
      const rows = (result || []).filter((row) => row && row.activity && row.product && (!this.activityId || String(row.activity.id) === this.activityId)).map((row) => {
        const maximum = Math.max(0, Math.min(99, Number(row.activity.perUserLimit || 0), Number(row.activity.availableStock || 0)))
        return { ...row, id: String(row.activity.id), product: format.product(row.product), priceText: format.money(row.activity.flashPrice), quantity: Math.min(maximum || 1, quantities.get(String(row.activity.id)) || 1), quantities: Array.from({ length: maximum }, (_, index) => index + 1), canBuy: row.activityState === 'ACTIVE' && maximum > 0, label: labels[row.activityState] || '暂不可用' }
      })
      feedback.update(this, { rows }); this.loadedOnce = true
      // 只向服务端重新核验，不能在本地倒计时结束时自行允许购买。
      let delay = Infinity
      for (const row of rows) {
        if (!['UPCOMING', 'ACTIVE', 'SOLD_OUT'].includes(row.activityState)) continue
        const boundary = row.activityState === 'UPCOMING' ? row.activity.startTime : row.activity.endTime
        const remaining = row.nextChangeInMillis == null
          ? Date.parse(String(boundary || '').replace(' ', 'T')) - Date.now()
          : Number(row.nextChangeInMillis)
        if (Number.isFinite(remaining)) delay = Math.min(delay, remaining < 0 ? 5000 : remaining + 50)
      }
      if (Number.isFinite(delay)) this.refreshTimer = setTimeout(() => {
        if (current()) return this.load()
      }, Math.min(delay, 2147483647))
    } catch (error) { if (current()) feedback.update(this, { error: error.message || '活动加载失败' }) }
    finally { if (current()) { this.fetching = false; feedback.update(this, { loading: false }) } }
  },
  quantityChange(event) {
    const index = this.data.rows.findIndex((row) => String(row.activity.id) === String(event.currentTarget.dataset.id))
    const choice = Number(event.detail.value)
    if (index >= 0 && Number.isInteger(choice) && this.data.rows[index].quantities[choice]) feedback.update(this, { [`rows[${index}].quantity`]: this.data.rows[index].quantities[choice] })
  },
  imageError(event) { const index = Number(event.currentTarget.dataset.index); if (Number.isInteger(index) && this.data.rows[index]) feedback.update(this, { [`rows[${index}].product.imageFailed`]: true }) },
  buy(event) {
    if (this.hidden) return
    const row = this.data.rows.find((item) => String(item.activity.id) === String(event.currentTarget.dataset.id))
    if (!row || !row.canBuy || this.data.loading || this.data.error) return
    const id = format.identifier(row.activity.id)
    if (!id || !row.quantities.includes(row.quantity)) return
    const url = `/pages/checkout/index?activityId=${id}&quantity=${row.quantity}`
    if (auth.requireLogin(url)) wx.navigateTo({ url })
  }
})
