import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { updatePageTitle } from '@/utils/brand'
import { isNativeApp } from '@/utils/appEnvironment'
import { loginRedirectLocation, notifyAuthRequired } from '@/utils/authNavigation'
import { clearStaleChunkRecovery, recoverFromStaleChunk } from '@/utils/chunkRecovery'
import { hasShopSession, restoreShopSession } from '@/utils/shopSession'

import { captureInvitation, bindPendingInvitation } from '@/utils/invitationBinding'
import { bindSharedInvitation } from '@/api/shop'

const routes = [
  { path: '/', name: 'Home', component: () => import('@/views/HomeView.vue') },
  { path: '/category', name: 'Category', component: () => import('@/views/CategoryView.vue') },
  { path: '/notices', name: 'NoticeList', component: () => import('@/views/NoticeListPage.vue') },
  { path: '/notices/:id', name: 'NoticeDetail', component: () => import('@/views/NoticeDetailPage.vue') },
  { path: '/messages', name: 'Messages', component: () => import('@/views/MessageCenterView.vue'), meta: { requiresAuth: true } },
  { path: '/messages/:id', name: 'MessageDetail', component: () => import('@/views/MessageDetailView.vue'), meta: { requiresAuth: true } },
  { path: '/support', name: 'ServiceTickets', component: () => import('@/views/ServiceTicketsView.vue'), meta: { requiresAuth: true } },
  { path: '/support/:id', name: 'ServiceTicketDetail', component: () => import('@/views/ServiceTicketDetailView.vue'), meta: { requiresAuth: true } },
  { path: '/product/:id', name: 'ProductDetail', component: () => import('@/views/ProductDetailView.vue') },
  { path: '/flash-sale', name: 'FlashSale', component: () => import('@/views/FlashSaleView.vue'), meta: { requiresAuth: true } },
  { path: '/live', name: 'LiveSquare', component: () => import('@/views/LiveSquareView.vue') },
  { path: '/live/:id', name: 'LiveRoom', component: () => import('@/views/LiveRoomView.vue') },
  { path: '/live-studio', name: 'LiveStudio', component: () => import('@/views/LiveStudioView.vue'), meta: { requiresAuth: true } },
  { path: '/new-arrivals', name: 'NewArrivals', component: () => import('@/views/NewArrivalsView.vue') },
  { path: '/brand-culture', name: 'BrandCulture', component: () => import('@/views/BrandCultureView.vue') },
  { path: '/cart', name: 'Cart', component: () => import('@/views/CartView.vue'), meta: { requiresAuth: true } },
  { path: '/checkout', name: 'Checkout', component: () => import('@/views/CheckoutView.vue'), meta: { requiresAuth: true } },
  { path: '/login', name: 'Login', component: () => import('@/surfaces/public/PublicLoginView.vue'), meta: { public: true } },
  { path: '/register', name: 'Register', component: () => import('@/surfaces/public/PublicLoginView.vue'), meta: { public: true } },
  { path: '/app-download', name: 'AppDownload', component: () => import('@/views/AppDownloadView.vue') },
  { path: '/forgot-password', name: 'ForgotPassword', component: () => import('@/views/ForgotPasswordView.vue'), meta: { public: true } },
  { path: '/legal/:type', name: 'Legal', component: () => import('@/views/LegalView.vue') },
  { path: '/profile', name: 'Profile', component: () => import('@/surfaces/public/PublicProfileView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/settings', name: 'ProfileSettings', component: () => import('@/views/ProfileSettingsView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/wallet', name: 'ProfileWallet', component: () => import('@/surfaces/public/PublicWalletView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/real-name', name: 'RealNameVerification', component: () => import('@/views/RealNameVerificationView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/security', name: 'ProfileSecurity', component: () => import('@/views/SecurityView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/security/change-login-password', name: 'ChangeLoginPassword', component: () => import('@/views/ChangeLoginPasswordView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/security/change-payment-password', name: 'ChangePaymentPassword', component: () => import('@/views/ChangePaymentPasswordView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/addresses', name: 'ProfileAddresses', component: () => import('@/views/AddressView.vue'), meta: { requiresAuth: true } },
  { path: '/profile/coupons', name: 'Coupons', component: () => import('@/views/CouponsView.vue'), meta: { requiresAuth: true } },
  { path: '/orders', name: 'Orders', component: () => import('@/views/OrdersView.vue'), meta: { requiresAuth: true } },
  { path: '/order-review/:id', name: 'OrderReview', component: () => import('@/views/OrderReviewView.vue'), meta: { requiresAuth: true } },
  { path: '/orders/:id', name: 'OrderDetail', component: () => import('@/views/OrderDetailView.vue'), meta: { requiresAuth: true } },
  { path: '/:pathMatch(.*)*', name: 'NotFound', redirect: '/' },
]

const router = createRouter({
  history: isNativeApp ? createWebHashHistory() : createWebHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 }
  },
})

// 发布新版本后，长时间未刷新的页面可能仍引用已经替换的旧分块文件。
// 遇到动态模块加载失败时直接进入目标地址，重新获取最新入口和页面资源。
router.onError((error, to) => {
  const targetHref = to ? router.resolve(to).href : undefined
  recoverFromStaleChunk(error, targetHref)
})

// 路由守卫只检查非敏感会话提示；真正身份始终由 HttpOnly Cookie 和服务端确认。
router.beforeEach(async (to, from, next) => {
  captureInvitation(to.query, sessionStorage, Date.now(), hasShopSession())
  const authenticated = !to.meta.requiresAuth
    || hasShopSession()
    || await restoreShopSession('public')
  if (!authenticated) {
    notifyAuthRequired('请先登录')
    next(loginRedirectLocation(to.fullPath))
  } else {
    next()
  }
})

router.afterEach((to) => {
  clearStaleChunkRecovery()
  updatePageTitle(to.name)
  void bindPendingInvitation({ hasSession: hasShopSession, restoreSession: restoreShopSession,
    bind: bindSharedInvitation, owner: () => localStorage.getItem('shop_member') })
})

export default router
