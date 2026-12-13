<template>
  <div class="login-page">
    <main class="login-shell">
      <aside class="developer-panel">
        <div class="developer-brand">
          <span class="developer-logo-wrap">
            <img :src="lingqiLogo" alt="长沙灵启软件开发有限公司 Logo" />
          </span>
          <div>
            <strong>长沙灵启软件开发有限公司</strong>
            <span>商城系统定制与数字化经营服务商</span>
          </div>
        </div>

        <div class="developer-copy">
          <h2>{{ isPlatformPortal ? '平台经营管理' : '店铺日常经营' }}</h2>
          <p>{{ isPlatformPortal ? '审核商户与商品，跟进交易，核对经营数据。' : '管理商品、处理发货和售后，查看货款。' }}</p>
          <svg class="parcel-art" viewBox="0 0 460 232" fill="none" aria-hidden="true">
            <g stroke="#93aef4" stroke-width="1.5" stroke-linejoin="round">
              <path d="M4 166 181 225 455 129M96 120l173 65 149-57M4 101l97 33 334-110" stroke-dasharray="4 6" />
              <path d="m100 77 114-43 114 43-114 43z" fill="#fff"/>
              <path d="m100 77 114 43v90l-114-44z" fill="#bbceff"/>
              <path d="m214 120 114-43v89l-114 44z" fill="#5e86ef"/>
              <path d="m146 60 25-10 114 43v37l-25 9v-36z" fill="#315cdd" stroke="#315cdd"/>
              <path d="m115 125 56 22v38l-56-22z" fill="#fff" />
              <path d="m125 139 35 13m-35-4 23 9" stroke="#315cdd" stroke-width="3"/>
              <path d="m339 130 44-17 47 18-44 17z" fill="#fff"/>
              <path d="m339 130 47 18v38l-47-18z" fill="#bbceff"/>
              <path d="m386 148 44-17v38l-44 17z" fill="#8faefc"/>
              <path d="m362 121 47 18v15" stroke="#315cdd" stroke-width="8"/>
              <path d="M20 50h87v46H51l-17 14V96H20z" fill="#fff"/>
              <path d="M35 66h58m-58 13h38" stroke="#315cdd" stroke-width="4"/>
            </g>
            <circle cx="337" cy="49" r="28" fill="#315cdd" />
            <path d="m324 49 9 9 17-18" stroke="white" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>

        <div class="service-statement">
          <strong>技术服务说明</strong>
          <p>
            本管理系统由长沙灵启软件开发有限公司提供软件开发、部署实施与技术维护服务。
            商城商品经营、订单履约、售后服务及用户运营由本商城经营主体负责。
          </p>
        </div>
      </aside>

      <section class="login-panel">
        <div class="login-content">
          <div class="login-eyebrow">{{ portalEyebrow }}</div>
          <div class="login-brand">
            <img :src="loginLogoSrc" :alt="`${brand.brandName} Logo`" @error="handleLoginLogoError" />
            <div>
              <h1>{{ loginHeading }}</h1>
              <p class="portal-description">{{ portalDescription }}</p>
            </div>
          </div>
          <el-alert
            v-if="sessionNotice"
            class="session-notice"
            :title="sessionNotice"
            type="warning"
            show-icon
            :closable="false"
          />
          <el-form ref="formRef" :model="form" :rules="rules" label-position="top" size="large" @keyup.enter="handleLogin">
            <el-form-item prop="username" label="账号">
              <el-input v-model="form.username" :placeholder="accountPlaceholder" clearable />
            </el-form-item>
            <el-form-item prop="password" label="密码">
              <el-input v-model="form.password" placeholder="密码" type="password" show-password clearable />
            </el-form-item>
            <el-form-item prop="captchaCode" label="图形验证码">
              <div class="captcha-row">
                <el-input v-model="form.captchaCode" placeholder="图形验证码" maxlength="4" clearable />
                <button type="button" class="captcha-refresh" title="看不清？换一张" aria-label="刷新图形验证码" @click="refreshCaptcha">
                  <img class="captcha-image" :src="captchaImage" alt="图形验证码" />
                  <span>换一张</span>
                </button>
              </div>
            </el-form-item>
            <el-button type="primary" :loading="loading" class="login-button" @click="handleLogin">
              登录{{ portalButtonLabel }}
            </el-button>
          </el-form>
        </div>

        <div class="mobile-provider">
          <img :src="lingqiLogo" alt="长沙灵启软件开发有限公司 Logo" />
          <span>开发与技术维护：长沙灵启软件开发有限公司</span>
        </div>
      </section>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { getLoginCaptcha, login } from '@/api/auth'
import { getShopBrand } from '@/api/shopBrand'
import { useAppStore } from '@/store'
import lingqiLogo from '@/assets/lingqi-logo-mark.png'
import { consumeAdminSessionNotice } from '@/utils/adminSession'
import { updateAdminBrowserLogo } from '@/utils/adminBrand'
import {
  ADMIN_PORTAL_MERCHANT,
  ADMIN_PORTAL_PLATFORM,
  adminPortalForAccount,
  normalizeAdminPortal,
  saveAdminPortal,
} from '@/utils/adminPortal'
import { resolveAdminRedirect } from '@/utils/adminWorkspace'

const defaultLogo = lingqiLogo
const router = useRouter()
const route = useRoute()
const store = useAppStore()
const formRef = ref()
const loading = ref(false)
const captchaImage = ref('')
const sessionNotice = ref(consumeAdminSessionNotice())
const brand = reactive({ brandName: localStorage.getItem('admin_brand_name') || '商城', logoUrl: '' })
const brandLogoLoadFailed = ref(false)
const loginLogoSrc = computed(() => brandLogoLoadFailed.value ? defaultLogo : (brand.logoUrl || defaultLogo))
const portal = computed(() => normalizeAdminPortal(route.meta.portal, ADMIN_PORTAL_MERCHANT))
const isPlatformPortal = computed(() => portal.value === ADMIN_PORTAL_PLATFORM)
const portalEyebrow = computed(() => isPlatformPortal.value ? 'PLATFORM CONSOLE' : 'MERCHANT CONSOLE')
const loginHeading = computed(() => `${brand.brandName}${isPlatformPortal.value ? '平台总后台' : '商家后台'}`)
const portalDescription = computed(() => isPlatformPortal.value
  ? '仅供平台管理人员登录'
  : '仅供已开通的商家账号登录')
const accountPlaceholder = computed(() => isPlatformPortal.value ? '平台管理员账号' : '商家账号')
const portalButtonLabel = computed(() => isPlatformPortal.value ? '平台总后台' : '商家后台')
watch(portal, (value) => saveAdminPortal(value), { immediate: true })
const handleLoginLogoError = () => {
  if (loginLogoSrc.value === defaultLogo) return
  brandLogoLoadFailed.value = true
  updateAdminBrowserLogo('')
}

const form = reactive({
  username: '',
  password: '',
  captchaId: '',
  captchaCode: '',
})

const rules = {
  username: [{ required: true, message: '请输入后台账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
  captchaCode: [{ required: true, message: '请输入图形验证码', trigger: 'blur' }],
}

const refreshCaptcha = async () => {
  const res = await getLoginCaptcha()
  form.captchaId = res.data.captchaId
  form.captchaCode = ''
  captchaImage.value = res.data.image
}

const loadBrand = async () => {
  try {
    const res = await getShopBrand()
    brand.brandName = res.data?.brandName?.trim() || '商城'
    brand.logoUrl = res.data?.logoUrl || ''
    brandLogoLoadFailed.value = false
    localStorage.setItem('admin_brand_name', brand.brandName)
    document.title = `${loginHeading.value}登录`
    updateAdminBrowserLogo(brand.logoUrl)
  } catch {
    // 品牌读取失败不阻断管理员登录。
  }
}

const handleLogin = async () => {
  await formRef.value?.validate()
  loading.value = true
  try {
    const res = await login({ ...form, portal: portal.value })
    const accountPortal = adminPortalForAccount(res.data?.admin)
    if (accountPortal !== portal.value) {
      throw new Error('账号或密码错误')
    }
    saveAdminPortal(accountPortal)
    store.setAuth(res.data)
    ElMessage.success('登录成功')
    if (Number(res.data?.admin?.mustChangePassword) === 1) {
      router.replace('/change-password')
      return
    }
    router.replace(resolveAdminRedirect(route.query.redirect, res.data?.admin))
  } catch (error) {
    await refreshCaptcha()
    throw error
  } finally {
    loading.value = false
  }
}

onMounted(() => Promise.allSettled([refreshCaptcha(), loadBrand()]))
</script>

<style scoped lang="scss">
.login-page {
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 36px;
}
.login-shell {
  width: min(1040px, 100%);
  display: grid;
  grid-template-columns: minmax(0, 1.14fr) minmax(400px, 1fr);
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid var(--admin-border);
  background: var(--admin-surface);
  box-shadow: 0 18px 58px rgb(30 54 91 / 8%);
}
.developer-panel, .login-panel { min-width: 0; display: flex; flex-direction: column; }
.developer-panel {
  padding: 38px clamp(28px, 3vw, 50px);
  background: #eaf0ff;
  color: #172f63;
  .developer-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    img { width: 44px; height: 44px; object-fit: contain; display: block; }
    strong { font-size: 16px; }
    div span { display: block; margin-top: 3px; color: #546786; font-size: 12px; }
  }
}
.developer-copy {
  margin: auto 0;
  padding: 38px 0 18px;
  h2 { font-size: clamp(28px, 2.6vw, 38px); font-weight: 650; letter-spacing: .02em; }
  p { color: #485e82; line-height: 1.65; margin-top: 8px; }
}
.parcel-art { display: block; width: 100%; max-height: 245px; margin: 14px auto; }
.service-statement {
  padding-top: 16px;
  border-top: 1px solid #d4dff8;
  strong { font-size: 13px; }
  p { margin: 6px 0 0; color: #506384; font-size: 12px; line-height: 1.7; }
}
.login-panel {
  justify-content: center;
  padding: 48px clamp(30px, 3vw, 52px);
  .login-content { width: 100%; max-width: 350px; margin: auto; }
  .login-eyebrow { font-size: 11px; font-weight: 700; letter-spacing: .15em; color: var(--admin-primary); }
  .login-brand {
    display: flex;
    align-items: center;
    gap: 13px;
    margin: 12px 0 26px;
    img { width: 44px; height: 44px; object-fit: contain; }
    h1 { font-size: 23px; overflow-wrap: anywhere; }
    p { margin-top: 5px; color: var(--admin-muted); font-size: 13px; }
  }
}
.session-notice { margin-bottom: 16px; }
.login-content :deep(.el-form-item__label) { font-size: 13px; font-weight: 550; line-height: 1.5; }
.login-content :deep(.el-input__wrapper) { min-height: 44px; }
.login-content .login-button { width: 100%; height: 44px; font-size: 15px; margin-top: 6px; }
.captcha-row { display: flex; align-items: center; gap: 12px; width: 100%; }
.captcha-refresh {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 0;
  color: var(--admin-primary);
  background: transparent;
  cursor: pointer;
  font-size: 12px;
  white-space: nowrap;
}
.captcha-image { width: 104px; height: 42px; border-radius: 6px; border: 1px solid var(--admin-border); }
.mobile-provider { display: none; }
@media (max-width: 860px) {
  .login-page { padding: 22px 14px; }
  .login-shell { width: min(450px, 100%); grid-template-columns: minmax(0, 1fr); border-radius: 16px; }
  .developer-panel { display: none; }
  .login-panel { padding: 32px 20px 22px; }
  .mobile-provider {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: 24px;
    padding-top: 20px;
    border-top: 1px solid var(--admin-border);
    color: var(--admin-muted);
    font-size: 11px;
    img { width: 22px; height: 22px; object-fit: contain; }
  }
}
@media (max-width: 400px) {
  .login-panel .login-brand h1 { font-size: 19px; }
  .captcha-row { gap: 6px; }
  .captcha-image { width: 84px; }
}
</style>
