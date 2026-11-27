import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { calls, respondWith } from '../fixtures/mock-api.mjs'

const { doMYSSign } = await import('../src/MYS/index.js')
const { doCloudSign } = await import('../src/MihoyoCloud/index.js')
const COOKIE = 'ltuid_v2=offline-user; cookie_token_v2=offline-token-not-real'
const TOKEN = 'offline-cloud-token-not-real'
const role = { game_uid: 'offline-role', region: 'cn_gf01' }
const ok = data => ({ retcode: 0, message: 'OK', data })
const noWait = { sleep: async () => {} }
const envKeys = ['MYS_COOKIES', 'GENSHIN_TOKENS', 'STARRAIL_TOKENS', 'MYS_OFFLINE_SCENARIO']
let savedEnv
let savedConsole
let output

function normalReply(config) {
  const path = new URL(config.url).pathname
  if (path.endsWith('/getUserGameRolesByCookie')) return ok({ list: [role] })
  if (path.endsWith('/info')) return ok({ is_sign: false })
  if (path.endsWith('/sign')) return ok({ success: 0, is_risk: false, risk_code: 0 })
  throw new Error('Unexpected test request')
}

beforeEach(() => {
  savedEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]))
  for (const key of envKeys) delete process.env[key]
  process.env.MYS_COOKIES = COOKIE
  output = []
  savedConsole = Object.fromEntries(['log', 'info', 'error'].map(key => [key, console[key]]))
  for (const key of Object.keys(savedConsole)) console[key] = (...items) => output.push(items.join(' '))
  respondWith(normalReply)
})

afterEach(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  Object.assign(console, savedConsole)
})

test('expired login fails without attempting a sign-in', async () => {
  respondWith(() => ({ retcode: -100, message: '登录状态失效' }))
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.failed, 1)
  assert.equal(calls.length, 2)
  assert(calls.every(call => call.method === 'get'))
  assert(output.join('\n').includes('更新 MYS_COOKIES'))
  assert(!output.join('\n').includes('offline-token-not-real'))
})

test('new-domain login signs into the same host using the bound region', async () => {
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.success, 1)
  const post = calls.find(call => call.method === 'post')
  assert.equal(new URL(post.url).hostname, 'api-takumi.miyoushe.com')
  assert.deepEqual(JSON.parse(post.data), { act_id: 'e202311201442471', region: role.region, uid: role.game_uid })
  assert.equal(post.headers.get('x-rpc-app_version'), '2.117.0')
  assert.equal(post.headers.get('Cookie'), COOKIE)
  assert.equal(new Set(calls.map(call => call.headers.get('x-rpc-device_id'))).size, 1)
})

test('legacy-domain sessions remain usable', async () => {
  respondWith(config => new URL(config.url).hostname === 'api-takumi.miyoushe.com'
    ? { retcode: -100, message: '登录状态失效' } : normalReply(config))
  const result = await doMYSSign('StarRail', noWait)
  assert.equal(result.success, 1)
  assert.equal(new URL(calls.find(call => call.method === 'post').url).hostname, 'api-takumi.mihoyo.com')
})

test('activity login can remain on the legacy host after role lookup migrates', async () => {
  respondWith(config => config.url.endsWith('/info') && new URL(config.url).hostname === 'api-takumi.miyoushe.com'
    ? { retcode: -100, message: '登录状态失效' } : normalReply(config))
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.success, 1)
  assert.equal(new URL(calls[0].url).hostname, 'api-takumi.miyoushe.com')
  assert.equal(new URL(calls.find(call => call.method === 'post').url).hostname, 'api-takumi.mihoyo.com')
  assert.equal(calls.filter(call => call.method === 'post').length, 1)
})

test('unconfirmed activity status fails without submitting a sign-in', async () => {
  respondWith(config => config.url.endsWith('/info') ? ok({}) : normalReply(config))
  const result = await doMYSSign('StarRail', noWait)
  assert.equal(result.failed, 1)
  assert.equal(result.success, 0)
  assert(calls.every(call => call.method === 'get'))
})

test('already signed status avoids a second submission', async () => {
  respondWith(config => config.url.endsWith('/info') ? ok({ is_sign: true }) : normalReply(config))
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.already, 1)
  assert.equal(result.failed, 0)
  assert(calls.every(call => call.method === 'get'))
})

test('the already signed business code is not a failure', async () => {
  respondWith(config => config.method === 'post'
    ? { retcode: -5003, message: '已签到' } : normalReply(config))
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.already, 1)
  assert.equal(result.failed, 0)
})

test('verification-required response is not reported as a success', async () => {
  respondWith(config => config.method === 'post'
    ? ok({ is_risk: true, success: 1, challenge: 'private-test-challenge' }) : normalReply(config))
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.failed, 1)
  assert.equal(result.success, 0)
  assert(!output.join('\n').includes('private-test-challenge'))
})

test('each bound role keeps its own region and uid', async () => {
  const roles = [{ game_uid: 'offline-bilibili', region: 'cn_qd01' }, role]
  respondWith(config => config.url.endsWith('/getUserGameRolesByCookie')
    ? ok({ list: roles }) : normalReply(config))
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.success, 2)
  const posts = calls.filter(call => call.method === 'post').map(call => JSON.parse(call.data))
  assert.deepEqual(posts.map(item => [item.uid, item.region]), roles.map(item => [item.game_uid, item.region]))
})

test('an expired account does not reuse a previous account role', async () => {
  process.env.MYS_COOKIES = COOKIE + '\nltuid_v2=second; cookie_token_v2=expired-offline-token'
  respondWith(config => config.headers.get('Cookie').includes('expired-offline-token')
    ? { retcode: -100, message: '登录状态失效' } : normalReply(config))
  const result = await doMYSSign('Genshin', noWait)
  assert.equal(result.success, 1)
  assert.equal(result.failed, 1)
  assert.equal(calls.filter(call => call.method === 'post').length, 1)
})

test('unconfigured cloud games are skipped without a request', async () => {
  const result = await doCloudSign('CloudYS')
  assert.equal(result.configured, false)
  assert.equal(result.failed, 0)
  assert.equal(calls.length, 0)
})

test('cloud authentication failure is counted without logging its token', async () => {
  process.env.GENSHIN_TOKENS = TOKEN
  respondWith(() => ({ retcode: -100, message: '登录状态失效' }))
  const result = await doCloudSign('CloudYS')
  assert.equal(result.failed, 1)
  assert.equal(result.configured, true)
  assert(!output.join('\n').includes(TOKEN))
})

function runEntry(scenario, environment = {}) {
  return spawnSync(process.execPath, ['--import',
    new URL('../fixtures/mock-api.mjs', import.meta.url).href, 'main.js'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { ...process.env, MYS_COOKIES: COOKIE, GENSHIN_TOKENS: '', STARRAIL_TOKENS: '',
      MYS_OFFLINE_SCENARIO: scenario, ...environment },
    encoding: 'utf8', timeout: 15000
  })
}

test('normal command entry exits one for failed business results', () => {
  const result = runEntry('expired')
  assert.equal(result.status, 1, result.stderr)
  assert(result.stdout.includes('失败 2'))
  assert(!result.stdout.includes('offline-token-not-real'))
})

test('normal command entry accepts already signed results', () => {
  const result = runEntry('already')
  assert.equal(result.status, 0, result.stderr)
  assert(result.stdout.includes('已签到 2'))
})

test('a cloud-only configuration remains supported', () => {
  const result = runEntry('cloud-only', { MYS_COOKIES: '', GENSHIN_TOKENS: TOKEN })
  assert.equal(result.status, 0, result.stderr)
  assert(result.stdout.includes('成功 1'))
})

test('missing all account configuration fails explicitly', () => {
  const result = runEntry('already', { MYS_COOKIES: '' })
  assert.equal(result.status, 1, result.stderr)
  assert(result.stderr.includes('未配置 MYS_COOKIES'))
})
