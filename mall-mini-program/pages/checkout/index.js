const feedback = require('../../utils/feedback')
const request = require('../../utils/request')
const cart = require('../../utils/cart')
const format = require('../../utils/format')
const auth = require('../../utils/auth')
const payment = require('../../utils/payment')
const theme = require('../../utils/theme')
const catalog = require('../../utils/catalog')
const quantityRules = require('../../utils/quantity')
const session = require('../../utils/session')
const balanceMode = require('../../utils/balance-mode')
const { couponQuoteValid, canReviseRejectedOrder } = require('../../utils/h5-rules/couponAmounts')

function idempotencyKey() {
  return `MINI-CHECKOUT-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}
const emptyCheckoutDetails = () => ({
  rows: [], count: 0, total: '0.00', activityName: '', address: null,
  couponEnabled: false, couponOptions: [], couponPickerVisible: false,
  wechatPayEnabled: false, balanceAvailable: false, balanceSummary: null, balanceError: ''
})
const emptyPasswordSetup = () => ({ loginPassword: '', smsCode: '', newPassword: '', confirmPassword: '' })

Page({
  data: {
    ...theme.pageData(),
    loading: true,
    loadError: '',
    submitting: false,
    quoteLoading: false,
    quoteReady: false,
    quoteError: '',
    ...emptyCheckoutDetails(),
    couponClaimId: '', discount: '0.00',
    freight: '--',
    payTotal: '--',
    payType: 'WECHAT',
    needSmsVerify: false,
    smsCode: '',
    smsCooldown: 0,
    smsSending: false,
    passwordSetupVisible: false, passwordSetupBusy: false, passwordSetupSending: false,
    passwordSetupSaved: false, passwordSetupError: '', passwordSetupCooldown: 0,
    passwordSetupForm: emptyPasswordSetup(),
    remark: '', remarkEditorVisible: false, remarkDraft: ''
  },
  onLoad(options = {}) {
    theme.apply(this)
    this.flashSaleMode = Object.prototype.hasOwnProperty.call(options, 'activityId')
    this.setData({ couponEnabled: false })
    this.directMode = options.direct === '1'
    this.activityId = this.flashSaleMode ? format.identifier(options.activityId) : ''
    this.activityQuantity = options.quantity === undefined ? 1 : Number(options.quantity)
    this.route = this.flashSaleMode
      ? `/pages/checkout/index?activityId=${encodeURIComponent(options.activityId || '')}&quantity=${encodeURIComponent(options.quantity === undefined ? '1' : options.quantity)}`
      : this.directMode ? '/pages/checkout/index?direct=1' : '/pages/checkout/index'
    this.submitKey = idempotencyKey()
    this.checkoutOwner = session.getToken()
  },
  syncCheckoutOwner() {
    const token = session.getToken()
    if (this.checkoutOwner !== undefined && this.checkoutOwner !== token) {
      this.loadGeneration = (this.loadGeneration || 0) + 1
      this.invalidateQuote()
      clearInterval(this.smsTimer)
      clearInterval(this.passwordSetupTimer)
      this.selectedAddressId = ''
      this.setData({
        ...emptyCheckoutDetails(), loading: false, loadError: '', payType: 'WECHAT', couponClaimId: '',
        remark: '', remarkDraft: '', remarkEditorVisible: false, smsCode: '', smsCooldown: 0, smsSending: false,
        passwordSetupVisible: false, passwordSetupBusy: false, passwordSetupSending: false,
        passwordSetupSaved: false, passwordSetupForm: emptyPasswordSetup(), passwordSetupError: '', passwordSetupCooldown: 0
      })
    }
    this.checkoutOwner = token
    return token
  },
  onShow() {
    this.inactive = false
    this.syncCheckoutOwner()
    theme.apply(this)
    if (this.data.submitting || this.createdPaymentId) return
    if (auth.requireLogin(this.route || '/pages/checkout/index')) {
      if (!this.submitKey) this.submitKey = idempotencyKey()
      return this.load()
    }
    this.invalidateQuote()
    feedback.update(this, { loading: false, address: null, wechatPayEnabled: false })
  },
  invalidateQuote() {
    this.quoteGeneration = (this.quoteGeneration || 0) + 1
    this.quotedPayload = ''
    feedback.update(this, { quoteReady: false, quoteLoading: false, quoteError: '', freight: '--', payTotal: '--', discount: '0.00', needSmsVerify: false })
  },
  async load() {
    if (this.data.submitting || this.createdPaymentId) return
    const token = this.syncCheckoutOwner()
    const generation = this.loadGeneration = (this.loadGeneration || 0) + 1
    this.invalidateQuote()
    // Keep the selected ID for a retry, but never re-quote stale address or wallet data.
    feedback.update(this, { ...emptyCheckoutDetails(), loading: true, loadError: '' })
    try {
      if (this.flashSaleMode && this.directMode) throw new Error('结算入口无效，请返回重新选择')
      const source = this.flashSaleMode ? await this.loadActivity() : { rows: this.directMode ? cart.directItems() : cart.selected(), activityName: '' }
      if (!this.flashSaleMode) {
        source.rows = await catalog.refresh(source.rows, { checkLimits: true })
        const invalid = source.rows.find((row) => row.unavailable)
        if (invalid) throw new Error(invalid.unavailable)
      }
      if (generation !== this.loadGeneration || token !== session.getToken()) return
      const rows = source.rows.map((row) => {
        const productId = format.identifier(row.productId)
        const skuId = row.skuId === null || row.skuId === undefined || row.skuId === '' ? '' : format.identifier(row.skuId)
        if (!productId || (row.skuId && !skuId) || !quantityRules.valid(row.quantity)) {
          throw new Error('待结算商品信息无效，请返回重新选择')
        }
        return { ...row, productId, skuId, coverUrl: format.mediaUrl(row.coverUrl), priceText: format.money(row.salePrice) }
      })
      feedback.update(this, { rows, activityName: source.activityName,
        count: rows.reduce((sum, row) => sum + row.quantity, 0),
        total: format.money(rows.reduce((sum, row) => sum + Number(row.salePrice) * row.quantity, 0)) })
      if (!rows.length) throw new Error('没有待结算商品，请返回购物车选择')
      const [rawAddresses, config, wallet, businessConfig] = await Promise.all([
        request({ url: '/shop/addresses' }), request({ url: '/shop/pay/config' }), request({ url: '/shop/wallet/summary' }).catch(() => null),
        request({ url: '/shop/business-config' }).catch(() => null)
      ])
      if (token !== session.getToken() || generation !== this.loadGeneration) return
      const couponEnabled = !this.flashSaleMode && Number(businessConfig && businessConfig.couponEnabled) === 1
      feedback.update(this, { couponEnabled, couponClaimId: couponEnabled ? this.data.couponClaimId : '' })
      const addresses = (rawAddresses || []).filter((item) => format.identifier(item.id))
      const currentId = this.selectedAddressId
      const address = (addresses || []).find((item) => String(item.id) === currentId)
        || (addresses || []).find((item) => Number(item.isDefault) === 1) || (addresses || [])[0] || null
      this.selectedAddressId = address ? String(address.id) : ''
      const wechatPayEnabled = Boolean(config && config.wechatPayEnabled === true)
      const balanceModeEnabled = balanceMode.balanceTransactionsEnabled(businessConfig)
      const balanceAvailable = balanceModeEnabled && Boolean(wallet && typeof wallet.hasPaymentPassword === 'boolean' && wallet.balance != null && Number.isFinite(Number(wallet.balance)) && Number(wallet.balance) >= 0)
      const payType = this.data.payType === 'BALANCE' && balanceAvailable || !wechatPayEnabled && balanceAvailable ? 'BALANCE' : 'WECHAT'
      feedback.update(this, { address, wechatPayEnabled, balanceAvailable, balanceSummary: balanceAvailable ? { ...wallet, balanceText: format.money(wallet.balance) } : null, balanceError: balanceModeEnabled && !balanceAvailable ? '余额状态暂不可用，可刷新后重试' : '', payType })
      if (address) await this.quoteFreight(address)
    } catch (error) {
      if (generation !== this.loadGeneration || token !== session.getToken()) return
      feedback.update(this, { loadError: error.message || '结算信息加载失败' })
      feedback.toast({ title: error.message || '结算信息加载失败', icon: 'none' })
    } finally {
      if (generation === this.loadGeneration) {
        if (token !== session.getToken()) this.onShow()
        else feedback.update(this, { loading: false })
      }
    }
  },
  async loadActivity() {
    if (!this.activityId || !Number.isInteger(this.activityQuantity) || this.activityQuantity < 1 || this.activityQuantity > 99) {
      throw new Error('活动结算参数无效，请返回活动页重新选择')
    }
    const activities = await request({ url: '/shop/flash-sales' })
    const source = (activities || []).find((item) => format.identifier(item.activity && item.activity.id) === this.activityId)
    if (!source || source.activityState !== 'ACTIVE') throw new Error('该活动当前不可购买，请返回活动页查看')
    const activity = source.activity, product = source.product || {}, sku = source.sku
    const productId = format.identifier(product.id)
    const skuId = sku ? format.identifier(sku.id) : ''
    const activitySkuId = activity.skuId === null || activity.skuId === undefined ? '' : format.identifier(activity.skuId)
    if (!productId || productId !== format.identifier(activity.productId)
      || skuId !== activitySkuId || (activity.skuId !== null && activity.skuId !== undefined && !activitySkuId)) {
      throw new Error('活动商品信息不完整，请返回活动页重试')
    }
    const limit = Number(activity.perUserLimit), stock = Number(activity.availableStock)
    if (!Number.isInteger(limit) || !Number.isInteger(stock) || this.activityQuantity > Math.min(limit, stock)) {
      throw new Error('购买数量超过活动限购或剩余库存，请返回活动页调整')
    }
    if (activity.flashPrice === null || activity.flashPrice === undefined || !Number.isFinite(Number(activity.flashPrice)) || Number(activity.flashPrice) <= 0) {
      throw new Error('活动价格暂不可用，请稍后重试')
    }
    return { activityName: activity.activityName || '限时活动', rows: [{
      key: `flash-${this.activityId}`, productId, skuId, productName: product.productName,
      skuName: sku ? sku.skuName : '', coverUrl: (sku && sku.coverUrl) || product.coverUrl,
      salePrice: activity.flashPrice, quantity: this.activityQuantity
    }] }
  },
  acceptSelectedAddress(address) {
    const id = address && format.identifier(address.id)
    if (!id) return
    this.syncCheckoutOwner()
    this.selectedAddressId = id
    this.invalidateQuote()
  },
  chooseAddress() {
    if (this.data.submitting || this.createdPaymentId) return
    wx.navigateTo({
      url: '/pages/address/index?select=1',
      events: { addressSelected: (address) => this.acceptSelectedAddress(address) }
    })
  },
  async quoteFreight(address) {
    if (this.inactive || this.data.loadError) return
    if (this.checkoutOwner !== undefined && this.checkoutOwner !== session.getToken()) return this.onShow()
    const token = session.getToken()
    this.invalidateQuote()
    const generation = this.quoteGeneration
    const payload = this.orderPayload(address, false)
    feedback.update(this, { quoteLoading: true })
    try {
      const quote = await request({
        url: '/shop/orders/freight-quote', method: 'POST',
        data: payload
      })
      if (generation !== this.quoteGeneration || token !== session.getToken()) return
      if (!couponQuoteValid(quote, payload.couponClaimId)) {
        throw new Error('结算金额返回异常，请重新计算')
      }
      const needSmsVerify = await this.checkPaymentVerify(quote.payAmount)
      if (generation !== this.quoteGeneration || token !== session.getToken()) return
      this.quotedPayload = JSON.stringify(payload)
      feedback.update(this, {
        couponEnabled: !this.flashSaleMode && quote.couponEnabled === true,
        total: format.money(quote.productAmount),
        freight: format.money(quote.freightAmount),
        payTotal: format.money(quote.payAmount),
        discount: format.money(quote.discountAmount || 0),
        couponOptions: (Array.isArray(quote.coupons) ? quote.coupons : []).map(c => ({...c, claimId: format.identifier(c.claimId), amountText:format.money(c.amount), minimumText:format.money(c.minimumAmount)})),
        needSmsVerify, quoteReady: true, quoteError: ''
      })
    } catch (error) {
      if (generation !== this.quoteGeneration || token !== session.getToken()) return
      if (this.data.couponClaimId && String(error.message || '').includes('已关闭优惠券')) {
        feedback.update(this, { couponEnabled: false, couponClaimId: '', couponOptions: [], couponPickerVisible: false })
        await this.quoteFreight(address)
        return
      }
      feedback.update(this, { quoteReady: false, freight: '--', payTotal: '--', quoteError: error.message || '结算金额计算失败，请重试' })
    } finally {
      if (generation === this.quoteGeneration) {
        if (token !== session.getToken()) this.onShow()
        else feedback.update(this, { quoteLoading: false })
      }
    }
  },
  retryQuote() {
    if (this.data.submitting || this.data.quoteLoading) return
    if (this.data.loadError) return this.load()
    if (this.data.address) return this.quoteFreight(this.data.address)
  },
  openCoupons() {
    if (this.data.submitting || this.createdPaymentId || !this.data.couponEnabled) return
    this.couponOwner=session.getToken()
    this.setData({couponPickerVisible:true})
  },
  closeCoupons() { this.setData({couponPickerVisible:false}) },
  async chooseCoupon(event) {
    if (this.data.submitting || this.createdPaymentId || this.couponOwner!==session.getToken()) return this.closeCoupons()
    if (this.orderAttempted) return feedback.notice('订单提交结果待确认，请先到待支付订单查看，避免重复创建订单')
    const id=format.identifier(event.currentTarget.dataset.id) || ''
    if(id && !this.data.couponOptions.some(c=>c.claimId===id && c.usable))return
    this.setData({couponClaimId:id,couponPickerVisible:false})
    this.submitKey=idempotencyKey()
    if(this.data.address)await this.quoteFreight(this.data.address)
  },
  claimCoupons() { this.closeCoupons(); wx.navigateTo({url:'/pages/coupons/index?tab=catalog'}) },
  async checkPaymentVerify(amount) {
    const config = await request({ url: '/payment/checkVerify', params: { amount } })
    if (!config || typeof config.needVerify !== 'boolean') throw new Error('支付验证配置加载失败，请重新计算')
    return config.needVerify
  },
  smsCodeInput(event) {
    feedback.update(this, { smsCode: String(event.detail.value || '').replace(/\D/g, '').slice(0, 6) })
  },
  async sendPaymentSms() {
    if (this.inactive) return
    if (this.checkoutOwner !== session.getToken()) return this.onShow()
    if (this.data.smsSending || this.data.smsCooldown > 0) return
    const token = session.getToken()
    feedback.update(this, { smsSending: true })
    try {
      await request({ url: '/sms/send/payment', method: 'POST' })
      if (token !== session.getToken()) return
      feedback.update(this, { smsCooldown: 60 })
      clearInterval(this.smsTimer)
      this.smsTimer = setInterval(() => {
        const next = Math.max(0, this.data.smsCooldown - 1)
        feedback.update(this, { smsCooldown: next })
        if (!next) clearInterval(this.smsTimer)
      }, 1000)
      feedback.toast({ title: '验证码已发送', icon: 'success' })
    } catch (error) {
      if (token === session.getToken()) feedback.toast({ title: error.message || '验证码发送失败', icon: 'none' })
    } finally { if (token === session.getToken()) feedback.update(this, { smsSending: false }) }
  },
  onHide() {
    this.inactive = true
    this.passwordSetupGeneration = (this.passwordSetupGeneration || 0) + 1
    clearInterval(this.passwordSetupTimer)
    this.setData({ smsCode: '', remarkEditorVisible: false, remarkDraft: '', couponPickerVisible: false,
      passwordSetupVisible: false, passwordSetupBusy: false, passwordSetupSending: false,
      passwordSetupSaved: false, passwordSetupForm: emptyPasswordSetup(), passwordSetupError: '', passwordSetupCooldown: 0 })
    this.loadGeneration = (this.loadGeneration || 0) + 1
    this.invalidateQuote()
  },
  onUnload() { this.onHide(); clearInterval(this.smsTimer) },
  orderPayload(address, includeRemark = true) {
    return {
      addressId: format.identifier(address.id),
      ...(this.data.couponClaimId ? {couponClaimId:this.data.couponClaimId} : {}),
      payType: this.data.payType,
      businessType: this.flashSaleMode ? 'FLASH_SALE' : 'NORMAL',
      ...(this.flashSaleMode ? { businessSourceId: this.activityId } : {}),
      remark: includeRemark && this.data.remark ? this.data.remark : undefined,
      ...(includeRemark ? { smsCode: this.data.needSmsVerify ? this.data.smsCode : undefined } : {}),
      items: this.data.rows.map((row) => ({ productId: row.productId, skuId: row.skuId || undefined, quantity: row.quantity }))
    }
  },
  openRemark() {
    if (this.inactive || this.data.submitting || this.createdPaymentId) return
    this.remarkOwner = session.getToken()
    this.setData({ remarkDraft: this.data.remark, remarkEditorVisible: true })
  },
  remarkInput(event) { if (this.data.remarkEditorVisible && !this.data.submitting) this.setData({ remarkDraft: String(event.detail.value || '').slice(0, 500) }) },
  cancelRemark() { this.setData({ remarkEditorVisible: false, remarkDraft: '' }) },
  saveRemark() {
    if (!this.data.remarkEditorVisible || this.inactive || this.data.submitting || this.createdPaymentId) return
    if (this.remarkOwner !== session.getToken()) { this.cancelRemark(); return }
    this.setData({ remark: this.data.remarkDraft.trim(), remarkEditorVisible: false, remarkDraft: '' })
  },
  stopRemarkTap() {},
  selectPayType(event) {
    const payType = event.currentTarget.dataset.type
    if (this.data.submitting || this.createdPaymentId || this.data.loading || !['WECHAT','BALANCE'].includes(payType) || (payType === 'WECHAT' ? !this.data.wechatPayEnabled : !this.data.balanceAvailable)) return
    this.setData({ payType }); this.invalidateQuote(); if (this.data.address) return this.quoteFreight(this.data.address)
  },
  openPasswordSetup() {
    this.passwordSetupOwner = session.getToken()
    this.passwordSetupGeneration = (this.passwordSetupGeneration || 0) + 1
    this.setData({ passwordSetupVisible: true, passwordSetupSaved: false, passwordSetupError: '', passwordSetupForm: emptyPasswordSetup() })
  },
  closePasswordSetup() {
    if (this.data.passwordSetupBusy) return
    this.passwordSetupGeneration = (this.passwordSetupGeneration || 0) + 1
    clearInterval(this.passwordSetupTimer)
    this.setData({ passwordSetupVisible: false, passwordSetupSaved: false, passwordSetupSending: false,
      passwordSetupCooldown: 0, passwordSetupError: '', passwordSetupForm: emptyPasswordSetup() })
  },
  openLoginPasswordSetup() {
    if (this.data.passwordSetupBusy) return
    this.closePasswordSetup()
    wx.navigateTo({ url: '/pages/account-security/index?mode=password' })
  },
  passwordSetupInput(event) {
    if (!this.data.passwordSetupVisible || this.data.passwordSetupBusy) return
    const field = event.currentTarget.dataset.field
    if (!Object.hasOwnProperty.call(emptyPasswordSetup(), field)) return
    let value = String(event.detail.value || '')
    if (field !== 'loginPassword') value = value.replace(/\D/g, '').slice(0, 6)
    this.setData({ [`passwordSetupForm.${field}`]: value, passwordSetupError: '' })
  },
  async sendPasswordSetupCode() {
    if (this.checkoutOwner !== session.getToken()) return this.onShow()
    if (!this.data.passwordSetupVisible || this.data.passwordSetupBusy || this.data.passwordSetupSending || this.data.passwordSetupCooldown || this.inactive) return
    const token = session.getToken(), generation = this.passwordSetupGeneration
    const current = () => !this.inactive && token === session.getToken() && this.passwordSetupOwner === token && generation === this.passwordSetupGeneration
    this.setData({ passwordSetupSending: true, passwordSetupError: '' })
    try {
      await request({ url: '/sms/send/payment-password', method: 'POST' })
      if (!current()) return
      this.setData({ passwordSetupCooldown: 60 })
      clearInterval(this.passwordSetupTimer)
      this.passwordSetupTimer = setInterval(() => {
        if (!current()) return clearInterval(this.passwordSetupTimer)
        const next = Math.max(0, this.data.passwordSetupCooldown - 1)
        this.setData({ passwordSetupCooldown: next })
        if (!next) clearInterval(this.passwordSetupTimer)
      }, 1000)
      feedback.toast({ title: '验证码已发送', icon: 'success' })
    } catch (error) { if (current()) this.setData({ passwordSetupError: error.message || '验证码发送失败' }) }
    finally { if (current()) this.setData({ passwordSetupSending: false }) }
  },
  async savePasswordSetup() {
    if (this.checkoutOwner !== session.getToken()) return this.onShow()
    if (!this.data.passwordSetupVisible || this.data.passwordSetupBusy || this.inactive) return
    const form = { ...this.data.passwordSetupForm }
    if (!form.loginPassword) return this.setData({ passwordSetupError: '请输入当前商城登录密码' })
    if (!/^\d{6}$/.test(form.smsCode)) return this.setData({ passwordSetupError: '请输入6位短信验证码' })
    if (!/^\d{6}$/.test(form.newPassword)) return this.setData({ passwordSetupError: '支付密码必须是6位数字' })
    if (form.newPassword !== form.confirmPassword) return this.setData({ passwordSetupError: '两次输入的支付密码不一致' })
    const token = session.getToken(), generation = this.passwordSetupGeneration
    const current = () => !this.inactive && token === session.getToken() && this.passwordSetupOwner === token && generation === this.passwordSetupGeneration
    this.setData({ passwordSetupBusy: true, passwordSetupError: '' })
    try {
      await request({ url: '/shop/wallet/payment-password', method: 'PUT', data: {
        loginPassword: form.loginPassword, smsCode: form.smsCode, newPassword: form.newPassword
      } })
      if (!current()) return
      this.setData({ 'balanceSummary.hasPaymentPassword': true, passwordSetupSaved: true, passwordSetupForm: emptyPasswordSetup() })
    } catch (error) { if (current()) this.setData({ passwordSetupError: error.message || '支付密码设置失败' }) }
    finally { if (current()) this.setData({ passwordSetupBusy: false, passwordSetupForm: emptyPasswordSetup() }) }
  },
  async continueAfterPasswordSetup() {
    if (!this.data.passwordSetupSaved || this.data.passwordSetupBusy || this.passwordSetupOwner !== session.getToken()) return
    this.closePasswordSetup()
    await this.submit()
  },
  async submit() {
    if (this.inactive || this.data.remarkEditorVisible || this.data.loadError) return
    if (this.data.passwordSetupVisible) return
    if (this.data.submitting || this.createdPaymentId) return
    if (this.checkoutOwner !== session.getToken()) return this.onShow()
    if (!auth.requireLogin(this.route || '/pages/checkout/index')) return
    if (!this.data.wechatPayEnabled && !this.data.balanceAvailable) return feedback.notice('当前没有可用的在线支付方式，请联系商城客服')
    if (!this.data.address) { feedback.toast({ title: '请先添加收货地址', icon: 'none' }); return }
    if (this.data.loading || this.data.quoteLoading || !this.data.quoteReady
        || this.quotedPayload !== JSON.stringify(this.orderPayload(this.data.address, false))) {
      feedback.toast({ title: this.data.quoteLoading ? '结算金额正在计算，请稍候' : '请先完成结算金额计算', icon: 'none' })
      return
    }
    if (this.data.payType === 'WECHAT' && !this.data.wechatPayEnabled) {
      wx.showModal({ title: '微信支付暂未开放', content: '当前客户尚未完成微信支付商户资料配置与真实联调，因此不会创建无法支付的新订单。', showCancel: false })
      return
    }
    if (this.data.needSmsVerify && !/^\d{6}$/.test(this.data.smsCode)) {
      feedback.toast({ title: '请输入6位支付验证码', icon: 'none' })
      return
    }
    if (this.data.payType === 'BALANCE') {
      if (!this.data.balanceAvailable || !this.data.balanceSummary) return feedback.notice('余额状态暂不可用，请重新加载')
      if (this.data.balanceSummary.paymentPasswordLocked) return feedback.notice('支付密码已锁定，请稍后刷新安全状态')
      if (Number(this.data.balanceSummary.balance) < Number(this.data.payTotal)) return feedback.notice('账户可用余额不足，请选择其他支付方式')
      if (!this.data.balanceSummary.hasPaymentPassword) return this.openPasswordSetup()
    }
    feedback.update(this, { submitting: true })
    const token = session.getToken(), payType = this.data.payType
    const submittedCartKeys = this.data.rows.map(row => row.key)
    const current = () => token === session.getToken()
    wx.showLoading({ title: '正在提交订单', mask: true })
    let paymentId = null
    const previousAttempt=this.orderAttempted
    try {
      this.orderAttempted=true
      const order = await request({
        url: this.flashSaleMode ? `/shop/flash-sales/${this.activityId}/orders` : '/shop/orders', method: 'POST', idempotencyKey: this.submitKey,
        data: this.orderPayload(this.data.address)
      })
      if (!current()) return
      paymentId = format.identifier(order && (order.checkoutId || (order.order && order.order.id)))
      this.createdPaymentId = paymentId || 'CREATED_WITH_UNKNOWN_ID'
      if (!paymentId) throw new Error('订单已提交，但订单标识异常，请到“我的订单”核对状态后再操作')
      if (this.directMode) cart.clearDirectCheckout()
      // Returning to the cart during submission can change selection. Remove
      // only this order's rows, preserving items that were not submitted.
      else if (!this.flashSaleMode) cart.removeMany(submittedCartKeys)
      wx.hideLoading()
      if (payType === 'BALANCE') {
        if (this.inactive) return
        const detailId = format.identifier(order && order.order && order.order.id)
        wx.redirectTo({ url: detailId ? `/pages/order-detail/index?id=${detailId}&autoPay=1` : '/pages/orders/index' })
        return
      }
      if (this.inactive) { await feedback.notice('订单已保留，请返回我的订单继续支付'); return }
      const confirmed = await payment.payOrder(paymentId, current)
      if (!current()) return
      await feedback.toast({ title: confirmed ? '支付成功' : '支付结果确认中', icon: confirmed ? 'success' : 'none' })
      wx.redirectTo({ url: '/pages/orders/index' })
    } catch (error) {
      wx.hideLoading()
      if (!current()) return
      if (this.createdPaymentId) {
        wx.showModal({
          title: '订单已保留',
          content: !paymentId ? error.message : payment.isUserCancel(error)
            ? '你已取消微信支付，可在“我的订单 → 待支付”继续付款。'
            : `微信支付暂未完成：${error.message || '请稍后重试'}。订单已保留在待支付。`,
          showCancel: false,
          success: () => { if (current() && !this.inactive) wx.redirectTo({ url: '/pages/orders/index' }) }
        })
      } else {
        if(canReviseRejectedOrder(error,previousAttempt)){this.orderAttempted=false;this.submitKey=idempotencyKey()}
        feedback.toast({ title: error.message || '订单提交失败', icon: 'none', duration: 2600 })
      }
    } finally { wx.hideLoading(); feedback.update(this, { submitting: false, smsCode: '' }) }
  }
})
