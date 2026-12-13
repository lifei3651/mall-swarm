const feedback = require('./feedback')
const invite = require('./invite')
const request = require('./request')

const data = { invitationEnabled: true, inviteExpanded: false, inviteCode: '', inviteFromLink: false, inviteReady: true,
  inviteBusy: false, inviterName: '', inviteError: '', inviteConflict: false, candidateName: '', candidateValid: false }
function fingerprint() { return JSON.stringify(invite.getState()) }
async function preview(code) {
  const result = await request({ url: `/shop/public/inviter-preview/${encodeURIComponent(code)}` })
  if (!result || result.valid !== true || typeof result.nickname !== 'string' || !result.nickname.trim()) throw new Error('未找到有效邀请人，请向邀请人核对或更换邀请码')
  return result.nickname.trim().slice(0, 40)
}
const methods = {
  async loadInvitationMode() {
    if (this._inactive || this.data.submitting || this.data.authorizingPhone) return
    const sequence = this._invitationModeSequence = (this._invitationModeSequence || 0) + 1
    try {
      const config = await request({ url: '/shop/business-config' })
      if (this._inactive || sequence !== this._invitationModeSequence
        || this.data.submitting || this.data.authorizingPhone) return
      // Only a verified switch may change the mode. Reopening must work as well
      // as closing, and unchanged modes must preserve manually entered drafts.
      const mode = config && config.invitationEnabled
      if (![0, 1, '0', '1'].includes(mode)) return
      const enabled = Number(mode) === 1
      const changed = enabled !== this.data.invitationEnabled
      if (!enabled) {
        invite.clearPendingInvite()
        this._inviteFingerprint = ''
      }
      feedback.update(this, { invitationEnabled: enabled })
      if (changed || !enabled) this.syncInvitation(true)
    } catch (_) { /* The server still checks the switch at final registration. */ }
  },
  syncInvitation(force = false) {
    if (this.data.invitationEnabled === false) {
      this._verifiedInviteCode = ''
      this._inviteSequence = (this._inviteSequence || 0) + 1
      feedback.update(this, { ...data, invitationEnabled: false, inviteExpanded: false })
      return
    }
    const state = invite.getState(), key = JSON.stringify(state)
    if (!force && key === this._inviteFingerprint) return
    this._inviteFingerprint = key
    this._verifiedInviteCode = ''
    this._inviteSequence = (this._inviteSequence || 0) + 1
    feedback.update(this, { ...data, inviteCode: state.selected?.code || '', inviteFromLink: state.selected?.source === 'link',
      inviteExpanded: !!state.candidate || !!state.expired || !!state.invalid, inviteReady: !state.selected && !state.expired && !state.invalid, inviteConflict: !!state.candidate,
      inviteError: state.invalid ? '收到的邀请格式不正确，请重新打开分享或填写邀请码'
        : state.expired ? '先前邀请已过期，请重新打开分享或填写邀请码' : '' })
    if (state.selected) return this.checkInvitation()
  },
  toggleInvitation() { if (!this.data.submitting) feedback.update(this, { inviteExpanded: !this.data.inviteExpanded }) },
  invitationInput(event) {
    if (this.data.submitting || this.data.inviteFromLink || this.data.inviteConflict) return
    const value = String(event.detail.value || '').trim().toUpperCase().slice(0, 8)
    this._inviteSequence = (this._inviteSequence || 0) + 1
    this._verifiedInviteCode = ''
    feedback.update(this, { inviteExpanded: true, inviteCode: value, inviteReady: false, inviteBusy: false, inviterName: '', inviteError: '' })
  },
  async checkInvitation() {
    if (this.data.invitationEnabled === false) return
    if (this._inactive || this.data.submitting) return
    const code = invite.normalizeInviteCode(this.data.inviteCode)
    if (!code) { feedback.update(this, { inviteExpanded: true, inviteReady: false, inviteError: '请输入8位字母或数字邀请码' }); return }
    const sequence = this._inviteSequence = (this._inviteSequence || 0) + 1
    const stateKey = fingerprint(), candidate = invite.getState().candidate
    this._verifiedInviteCode = ''
    feedback.update(this, { inviteBusy: true, inviteReady: false, inviteError: '', inviterName: '', candidateName: '', candidateValid: false })
    try {
      let name = '', failure = ''
      try { name = await preview(code) } catch (error) { failure = error.message || '邀请人核对失败，请重试' }
      let candidateName = '', candidateValid = false
      if (candidate) {
        if (candidate.invalid) candidateName = '新邀请格式不正确，可保留当前邀请'
        else { try { candidateName = await preview(candidate.code); candidateValid = true } catch (_) { candidateName = '新邀请未核对成功，请保留当前邀请或重试' } }
      }
      if (this._inactive || sequence !== this._inviteSequence) return
      if (stateKey !== fingerprint()) { this.syncInvitation(true); return }
      if (name && !this.data.inviteFromLink && !candidate) {
        invite.setManualInvite(code)
        this._inviteFingerprint = fingerprint()
      }
      this._verifiedInviteCode = candidate || !name ? '' : code
      feedback.update(this, { inviteExpanded: !!failure || !!candidate, inviterName: name, inviteError: failure, candidateName, candidateValid, inviteConflict: !!candidate, inviteReady: !candidate && !!name })
    } catch (error) {
      if (!this._inactive && sequence === this._inviteSequence) feedback.update(this, { inviteExpanded: true, inviteReady: false, inviteError: error.message || '邀请人核对失败，请重试' })
    } finally {
      if (!this._inactive && sequence === this._inviteSequence) feedback.update(this, { inviteBusy: false })
    }
  },
  chooseInvitation(event) {
    if (this.data.submitting || this.data.inviteBusy) return
    const useNew = event.currentTarget.dataset.choice === 'new'
    if (useNew && !this.data.candidateValid) return
    invite.chooseCandidate(useNew)
    return this.syncInvitation(true)
  },
  editInvitation() {
    if (this.data.submitting || this.data.authorizingPhone || this.data.invitationEnabled === false) return
    this.clearInvitation()
    feedback.update(this, { inviteExpanded: true })
  },
  clearInvitation() {
    if (this.data.submitting || this.data.authorizingPhone) return
    invite.clearPendingInvite()
    this.syncInvitation(true)
  },
  invitationReady() {
    if (this.data.invitationEnabled === false) return true
    const pending = invite.getState()
    if (!this.data.inviteCode && !this.data.inviteConflict && !pending.selected && !pending.invalid && !pending.expired) return true
    if (this._inviteFingerprint !== fingerprint()) { this.syncInvitation(true); return false }
    if (this.data.inviteBusy) {
      feedback.toast({ title: '正在核对分享来源，请稍候再登录', icon: 'none' })
      return false
    }
    if (this.data.inviteConflict || !this.data.inviteReady) {
      feedback.update(this, { inviteExpanded: true })
      feedback.toast({ title: '请先处理邀请信息，或选择不使用本次邀请', icon: 'none' })
      return false
    }
    return true
  }
}
module.exports = { data, methods }
