// Run from the repository root. No application code is executed and no credentials are read.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { describe, journeys } from './guide.mjs'

const admin = 'mall-distribution-admin/src'
const h5 = 'mall-shop-web/src'
const mini = 'mall-mini-program'
const java = 'mall-distribution/src/main/java/com/macro/mall/distribution/controller'
const { babelParse } = createRequire(resolve(admin, '../package.json'))('@vue/compiler-sfc')
const read = path => readFileSync(path, 'utf8')
const parse = code => babelParse(code, { sourceType: 'unambiguous' }).program.body
const value = (obj, key) => obj?.properties?.find(p => p.key?.name === key || p.key?.value === key)?.value
const literal = (obj, key) => value(obj, key)?.value
const keyOf = (method, url) => method + ' ' + url.replace(/\{[^}]*\}/g, '{}')
const lines = (s, pos) => s.slice(0, pos).split('\n').length
const mappings = new Map()
const pages = []
const issues = new Set()

// Spring mappings are joined by verb and path shape, never by similar method names.
for (const file of readdirSync(java).filter(f => f.endsWith('Controller.java')).sort()) {
  const src = read(join(java, file))
  const annotation = src.split('public class')[0].match(/@RequestMapping\(([^)]*)\)/)
  const roots = annotation ? Array.from(annotation[1].matchAll(/"([^"]*)"/g), m => m[1]) : ['']
  for (const hit of src.matchAll(/^\s*@(Get|Post|Put|Delete|Patch)Mapping\b(?:\(([^)]*)\))?/gm)) {
    const verb = hit[1].toUpperCase()
    const route = hit[2]?.match(/"([^"]+)"/)?.[1] || ''
    const body = src.slice(hit.index + hit[0].length).split(/\n    (?:\}|@(?:Get|Post|Put|Delete|Patch)Mapping\b)/)[0]
    const method = body.match(/\bpublic\s+[\w.$<>?, \[\]]+?\s+(\w+)\s*\(/)?.[1]
    if (!method) throw Error(file + ' ' + hit[0])
    const signature = body.split(/\)\s*(?:throws[\w\s,.]*)?\{/)[0]
    const response = signature.match(/\bpublic\s+([\w.$<>?, \[\]]+?)\s+\w+\s*\(/)?.[1]
    const input = Array.from(signature.matchAll(/@(RequestBody|RequestParam|PathVariable|RequestPart)\b(?:\([^)]*\))?\s*(?:@\w+(?:\([^)]*\))?\s*)*([\w.$<>\[\],?]+)\s+(\w+)\b/g),
      m => ({kind:m[1], type:m[2], name:m[3]}))
    const summary = src.slice(0,hit.index).split('\n').slice(-3).join('\n').match(/@Operation\(\s*summary\s*=\s*"([^"]+)"/)?.[1]
    const line = lines(src, hit.index + hit[0].indexOf('@'))
    const services = [...new Set([...body.matchAll(/\b(\w+(?:Service|Coordinator)|auth|coupons)\.(\w+)\(/g)].map(m => m[1]+'.'+m[2]))]
    for (const root of roots) {
      const url = root + route
      const key = keyOf(verb, url)
      if (mappings.has(key)) throw Error('重复映射 ' + key)
      mappings.set(key, { verb, url, controller:file.slice(0,-5), method, line, services, summary, input, response })
    }
  }
}

function walk(node, visitor, context = '') {
  if (!node || typeof node !== 'object') return
  if (node.type === 'FunctionDeclaration') context = node.id?.name || context
  if (node.type === 'ObjectMethod') context = node.key?.name || context
  if (node.type === 'VariableDeclarator' && /Function/.test(node.init?.type)) context = node.id?.name || context
  if (node.type) visitor(node, context)
  for (const key of Object.keys(node)) {
    if (!['loc','extra','leadingComments','trailingComments','innerComments'].includes(key)) walk(node[key], visitor, context)
  }
}

function resolveSource(from, path) {
  if (!path?.startsWith('.') && !path?.startsWith('@/')) return
  const base = from.startsWith(admin) ? admin : h5
  const name = path.startsWith('@/') ? join(base,path.slice(2)) : join(dirname(from),path)
  return [name+'.js',name+'.vue',join(name,'index.js'),name].find(p => /\.(?:js|vue)$/.test(p) && existsSync(p))
}
function alternatives(node) {
  if (!node) return []
  if (node.type === 'ConditionalExpression') return [...alternatives(node.consequent), ...alternatives(node.alternate)]
  if (node.type === 'StringLiteral') return [node.value]
  if (node.type === 'TemplateLiteral') {
    let paths = [node.quasis[0].value.cooked]
    node.expressions.forEach((part, i) => {
      const branches = alternatives(part)
      paths = paths.flatMap(base => (branches.length ? branches : ['{}']).map(x => base+x+node.quasis[i+1].value.cooked))
    })
    return paths.map(p=>p.replace(/^\{\}\//,'/'))
  }
  return []
}

const cache = new Map()
function analyze(file) {
  if (cache.has(file)) return cache.get(file)
  const src = read(file)
  const code = file.endsWith('.vue') ? [...src.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n') : src
  const offset = src.slice(0, src.indexOf(code)).split('\n').length-1
  const deps = [], apis = [], calls = [], links = new Set()
  walk(parse(code), (n, name) => {
    if (n.type === 'ImportDeclaration') {
      const dep = resolveSource(file, n.source.value)
      if (!dep) return
      if (dep.includes('/api/')) {
        for (const spec of n.specifiers) if (spec.imported) apis.push([dep, spec.imported.name])
      } else if (dep.endsWith('.vue') || dep.includes('/composables/') || dep.includes('/utils/')) deps.push(dep)
    }
    if (n.type !== 'CallExpression') return
    const callee = n.callee.name || n.callee.property?.name
    if (callee === 'require') {
      const dep = resolveSource(file, n.arguments[0]?.value)
      if (dep?.includes('/utils/') && !/\/(theme|request|session|feedback|format|privacy|payload-encryption|h5-rules\/.+)\.js$/.test(dep)) {
        if (!dep.endsWith('/auth.js') || /auth\.(?:login|runtime)\(/.test(code)) deps.push(dep)
      }
    }
    const line = offset + n.loc.start.line
    function add(verb,url,fields=[]) {
      const key = keyOf(verb,url.split('?')[0])
      if (!mappings.has(key)) issues.add('未对应 ' + key + ' · ' + file)
      calls.push({key, name, src:file, line, fields})
    }
    if (callee==='saveCredentials' && file.endsWith('account-security/index.js')) add('PUT',n.arguments[0].value)
    if (callee==='fetch' && file.endsWith('orderRealtime.js')) add('GET',alternatives(n.arguments[0])[0].replace(/^\/api\//,'/'))
    if (!['request','uploadFile','service','requestApi','visiblePages'].includes(callee)) return
    const opts = n.arguments[callee==='visiblePages'?1:0]
    for (const options of opts?.type==='ConditionalExpression'?[opts.consequent,opts.alternate]:[opts]) {
      const urlNode = value(options,'url')
      const urls = alternatives(urlNode)
      const verbs = alternatives(value(options,'method'))
      if (!urls.length && urlNode && !file.endsWith('/foreground-refresh.js') && name!=='saveCredentials') issues.add('动态请求 ' + file + ':' + line)
      const fields = ['data','params'].flatMap(k=>(value(options,k)?.properties || []).map(p=>p.key?.name).filter(Boolean))
      // Named actions are restricted by the callers in these two pages.
      if (urls[0]==='/shop/orders/{}/{}' && file.endsWith('/orders/index.js')) urls.splice(0,1,...['cancel','receive'].map(a=>'/shop/orders/{}/'+a))
      if (urls[0]==='/shop/live-studio/rooms/{}/{}' && file.endsWith('/live-studio/index.js')) urls.splice(0,1,...['start','stop'].map(a=>'/shop/live-studio/rooms/{}/'+a))
      if (urls.length===1 && verbs.length>1) verbs.forEach(v=>add(v.toUpperCase(),urls[0],fields))
      else urls.forEach((u,i)=>add((verbs[i] || verbs[0] || (callee==='uploadFile' ? 'POST':'GET')).toUpperCase(),u,fields))
    }
  })
  if (file.startsWith(mini+'/pages/')) {
    const config = JSON.parse(read(file.replace(/\.js$/,'.json')))
    for (const component of Object.values(config.usingComponents || {})) {
      const path = component.startsWith('/') ? join(mini,component) : join(dirname(file),component)
      if (existsSync(path+'.js')) deps.push(path+'.js')
    }
    for (const m of src.matchAll(/\/pages\/([\w-]+)\/index\b/g)) links.add(m[0])
  } else {
    for (const m of src.matchAll(/(?:router\.(?:push|replace)\(\s*|\b(?:path|to)\s*[:=]\s*)['"\x60](\/[\w\-/.:]*)/g)) links.add(m[1])
  }
  const info = { deps, calls, apis, links }
  cache.set(file,info)
  return info
}

function references(path) {
  const refs = new Map()
  const seen = new Set()
  function collect(file, depth) {
    if (seen.has(file) || depth > 3) return
    seen.add(file)
    const { calls, apis, deps } = analyze(file)
    function add(item) {
      if (!refs.has(item.key)) refs.set(item.key, {...item, via:depth ? file : ''})
    }
    calls.forEach(add)
    for (const [dep, symbol] of apis) {
      for (const call of analyze(dep).calls) if (call.name === symbol) add(call)
    }
    for (const dep of deps) {
      if (/\/(?:brand|adminSession|shopSession|customerBusinessMode|runtimeErrors|payloadEncryption)\.js$/.test(dep)) continue
      collect(dep,depth+1)
    }
  }
  collect(path,0)
  return [...refs.values()]
}

function page(channel, path, title, file, guard, flags={}) {
  const info = analyze(file)
  const detail = describe(channel, path, title)
  const skip = channel==='team' && path==='/register'
  pages.push({channel,path,file,guard,...flags,...detail,calls:skip?[]:references(file),links:skip?[]:[...info.links].filter(x=>x!==path)})
}

for (const item of JSON.parse(read(mini+'/app.json')).pages) {
  const file = join(mini,item+'.js')
  const title = JSON.parse(read(join(mini,item+'.json'))).navigationBarTitleText
  const guard = ['home','category','product','cart','profile','campaign','store-content'].includes(item.split('/')[1]) ? '可浏览，部分操作需登录' : /requireLogin\(/.test(read(file)) ? '需登录' : '公开入口'
  page('mini', '/'+item,title,file,guard)
}

const workspace = read(admin+'/utils/adminWorkspace.js').split('MERCHANT_WORKSPACE_PATHS = Object.freeze([')[1].split('])')[0]
const merchantPaths = new Set(['/merchant/home','/merchant/login', ...Array.from(workspace.matchAll(/'(\/[^']+)'/g),m=>m[1])])
const redirects = []
for (const [channel, file] of Object.entries({
  web:h5+'/router/index.js', admin:admin+'/router/index.js',
  integrated:h5+'/surfaces/integrated/router.js', team:h5+'/surfaces/team/router.js'
})) {
  const list = parse(read(file)).flatMap(n=>n.declarations || []).find(d=>d.id.name==='routes').init
  function routes(nodes,prefix='') {
    for (const n of nodes.elements) {
      const raw = literal(n,'path')
      const path = raw.startsWith('/') ? raw : join(prefix,raw)
      const comp = value(n,'component')
      const children = value(n,'children')
      const meta = value(n,'meta')
      if (children) routes(children,path)
      if (value(n,'redirect')) redirects.push({channel,path,to:literal(n,'redirect') || '/tenant/list?editSection=banner'})
      if (!comp || children) continue
      const view = resolveSource(file,comp.body?.arguments?.[0]?.value)
      if (!view || !existsSync(view)) throw Error('无法解析 ' + file + ' ' + path)
      const guard = channel === 'admin' ? literal(meta,'permission') || (literal(meta,'public') ? '公开入口' : literal(meta,'settingsCenter') ? '至少一项设置权限' : '后台会话') : meta?.name==='protectedRoute' || literal(meta,'requiresAuth') ? '需登录' : '公开入口'
      const merchant = channel==='admin' && merchantPaths.has(path)
      const platform = channel==='admin' && !literal(meta,'merchantOnly') && path!=='/merchant/login'
      page(channel,path,literal(meta,'title') || literal(n,'name'),view,guard,{merchant,platform,routeName:literal(n,'name')})
    }
  }
  routes(list)
}
for (const p of pages) {
  if (p.channel==='mini' || (p.channel==='team' && p.path==='/register')) continue
  const refs = read(p.file).matchAll(/\bname\s*:\s*['"](\w+)['"]/g)
  for (const [,name] of refs) {
    const target = pages.find(q=>q.channel===p.channel && q.routeName===name && q!==p)
    if (target && !p.links.includes(target.path)) p.links.push(target.path)
  }
}
for (const [title,,,steps] of journeys) {
  for (const [role, target, action,,key] of steps) {
    const backend = target.startsWith('/')
    const page = pages.find(p => p.channel===(backend?'admin':'mini') && p.path===(backend?target:'/pages/'+target+'/index'))
    if (!page?.calls.some(c=>c.key===key) || !mappings.has(key)) throw Error([title,action,key].join(' · '))
    if (backend && !(role==='商家' ? page.merchant : page.platform)) throw Error('流程角色不匹配 '+action)
  }
}
if (new Set(pages.map(p=>p.channel+p.path)).size!==pages.length) throw Error('重复页面入口')
const used = new Set(pages.flatMap(p => p.calls.map(c=>c.key)))
const data = {
  versions:[read('VERSION').trim(),JSON.parse(read(mini+'/package.json')).version],
  pages, redirects, journeys, java, mappings:Object.fromEntries(mappings), problems:[...issues]
}
const counts = Object.fromEntries(['mini','web','admin','integrated','team'].map(c=>[c,pages.filter(p=>p.channel===c).length]))
console.log({counts, pages:pages.length, views:new Set(pages.map(p=>p.file)).size, matched:[...used].filter(k=>mappings.has(k)).length, mappings:mappings.size, redirects:redirects.length})
for (const issue of issues) console.warn(issue)
if (issues.size) throw Error('请先检查未识别的调用')
const out = process.argv[2]
if (!out) throw Error('请指定 .html 或 .json 输出文件')
if (out.endsWith('.json')) writeFileSync(out, JSON.stringify(data,null,2))
else if (out.endsWith('.html')) {
  const template = read(join(import.meta.dirname,'atlas.html'))
  const galleryFile = process.argv[3]
  const screenshots = galleryFile ? JSON.parse(read(galleryFile)).map(({channel, path, name, label, file}) => {
    if (!pages.some(p=>p.channel===channel && p.path===path)) throw Error('预览缺少页面 '+path)
    const image = readFileSync(join(dirname(galleryFile),file))
    if (image.subarray(0,8).toString('hex')!=='89504e470d0a1a0a') throw Error('预览仅允许 PNG 图片')
    return {channel,path,name,label,data:'data:image/png;base64,'+image.toString('base64')}
  }) : []
  const escaped = x => JSON.stringify(x).replace(/</g,'\\u003c')
  const result = template.replace('/*__DATA__*/null', () => escaped(data)).replace('/*__GALLERY__*/[]',()=>escaped(screenshots))
  writeFileSync(out,result)
  console.log('预览图',screenshots.length)
} else throw Error('不支持的文件类型')
