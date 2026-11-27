import axios from 'axios'
import md5 from 'md5'
import { v4 } from 'uuid'

// API compatibility changes are based on GildedFlames/MYS_Game_Singin#6.
const API_HOSTS = ['api-takumi.miyoushe.com', 'api-takumi.mihoyo.com']
const APP_VERSION = '2.117.0'
const WEB_SALT = '4751cb5557bfad5e249e58462c39fb0a'
const client = axios.create({ timeout: 20000, maxRedirects: 0 })

const GAMES = {
  Genshin: { gameBiz: 'hk4e_cn', actId: 'e202311201442471', signGame: 'hk4e' },
  StarRail: { gameBiz: 'hkrpg_cn', actId: 'e202304121516551' }
}

const randomSleep = (min, max) => new Promise(resolve => {
  const seconds = Math.floor(Math.random() * (max - min + 1)) + min
  setTimeout(resolve, seconds * 1000)
})

function cookieList() {
  return (process.env.MYS_COOKIES || '').split(/[,\r\n]+/)
    .map(value => value.trim()).filter(Boolean)
}

function headers(cookie, deviceId, game) {
  const timestamp = Math.floor(Date.now() / 1000)
  const nonce = Math.random().toString(36).slice(-6)
  const signature = md5(`salt=${WEB_SALT}&t=${timestamp}&r=${nonce}`)
  const result = {
    Cookie: cookie,
    DS: `${timestamp},${nonce},${signature}`,
    'User-Agent': `Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Mobile Safari/537.36 miHoYoBBS/${APP_VERSION}`,
    'x-rpc-app_version': APP_VERSION,
    'x-rpc-client_type': '5',
    'x-rpc-device_id': deviceId,
    'x-rpc-channel': 'miyousheluodi',
    'X-Requested-With': 'com.mihoyo.hyperion',
    Accept: 'application/json, text/plain, */*',
    'Content-Type': 'application/json;charset=utf-8',
    Origin: 'https://act.mihoyo.com',
    Referer: 'https://act.mihoyo.com/'
  }
  if (game.signGame) result['x-rpc-signgame'] = game.signGame
  return result
}

function describeFailure(retcode) {
  if (retcode === -100) return '当前接口未接受登录会话，请检查域名匹配或更新 MYS_COOKIES'
  if (retcode === -500001) return '接口验证失败，请在米游社查看账号状态'
  return '接口未确认成功'
}

async function request(config, label) {
  try {
    const response = await client.request(config)
    const data = response.data
    if (!data || typeof data !== 'object' || !Number.isInteger(data.retcode)) {
      console.error(`${label} 返回格式无效`)
      return null
    }
    if (data.retcode !== 0 && data.retcode !== -5003) {
      console.error(`${label} retcode=${data.retcode}，${describeFailure(data.retcode)}`)
    }
    return data
  } catch (error) {
    const status = error.response?.status
    console.error(`${label} 请求失败（${error.name || 'Error'}，HTTP ${status || '-'}）`)
    return null
  }
}

async function getRoles(cookie, game, deviceId, label) {
  for (const host of API_HOSTS) {
    const response = await request({
      method: 'GET',
      url: `https://${host}/binding/api/getUserGameRolesByCookie`,
      params: { game_biz: game.gameBiz },
      headers: headers(cookie, deviceId, game)
    }, `${label} 角色查询 ${host}`)
    if (response?.retcode === 0 && Array.isArray(response.data?.list)) {
      console.log(`${label} 登录有效，使用 ${host}，找到 ${response.data.list.length} 个角色`)
      return { roles: response.data.list, host }
    }
  }
  return null
}

async function getSignInfo(cookie, game, deviceId, params, preferredHost, label) {
  for (const host of new Set([preferredHost, ...API_HOSTS])) {
    const info = await request({
      method: 'GET', url: `https://${host}/event/luna/info`,
      params: { ...params, lang: 'zh-cn' }, headers: headers(cookie, deviceId, game)
    }, `${label} 签到状态查询 ${host}`)
    if (info?.retcode === 0 && info.data && typeof info.data.is_sign === 'boolean') {
      return { info: info.data, host }
    }
  }
  return null
}

async function signRole(cookie, game, deviceId, role, preferredHost, label) {
  if (!role.game_uid || !role.region) {
    console.error(`${label} 角色信息不完整`)
    return 'failed'
  }
  const params = { act_id: game.actId, region: role.region, uid: role.game_uid }
  // Role lookup and activity APIs may migrate at different times. A successful
  // binding query does not establish that the same host accepts activity login.
  const found = await getSignInfo(cookie, game, deviceId, params, preferredHost, label)
  if (!found) return 'failed'
  const { info, host } = found
  if (info.first_bind) {
    console.error(`${label} 需要先在米游社完成首次绑定与签到`)
    return 'failed'
  }
  if (info.is_sign === true) {
    console.log(`${label} 今日已签到`)
    return 'already'
  }

  const response = await request({
    method: 'POST', url: `https://${host}/event/luna/sign`,
    data: params, headers: headers(cookie, deviceId, game)
  }, `${label} 签到`)
  if (response?.retcode === -5003) {
    console.log(`${label} 今日已签到`)
    return 'already'
  }
  if (response?.retcode !== 0) return 'failed'
  const result = response.data || {}
  if (result.is_risk === true || result.success === 1 || (result.risk_code != null && result.risk_code !== 0)) {
    console.error(`${label} 需要在米游社手动完成验证，本次未确认签到`)
    return 'failed'
  }
  console.log(`${label} 签到成功`)
  return 'success'
}

async function doMYSSign(gameKey, { sleep = randomSleep } = {}) {
  const game = GAMES[gameKey]
  if (!game) throw new Error('Unsupported MYS game')
  const cookies = cookieList()
  const stats = { configured: cookies.length > 0, success: 0, already: 0, failed: 0, skipped: 0 }
  if (!cookies.length) {
    console.info(`[${gameKey}] 未配置 MYS_COOKIES，跳过`)
    stats.skipped = 1
    return stats
  }
  for (let i = 0; i < cookies.length; i += 1) {
    const label = `[${gameKey}] 账号 ${i + 1}`
    const deviceId = v4()
    const found = await getRoles(cookies[i], game, deviceId, label)
    if (!found) {
      stats.failed += 1
    } else if (!found.roles.length) {
      console.info(`${label} 未绑定该游戏角色，跳过`)
      stats.skipped += 1
    } else {
      for (let j = 0; j < found.roles.length; j += 1) {
        const role = found.roles[j]
        const result = await signRole(cookies[i], game, deviceId, role, found.host,
          `${label} 角色 ${j + 1}（${role.region || '未知区服'}）`)
        stats[result] += 1
        if (j < found.roles.length - 1) await sleep(1, 3)
      }
    }
    if (i < cookies.length - 1) await sleep(3, 9)
  }
  console.info(`[${gameKey}] 成功 ${stats.success}，已签到 ${stats.already}，失败 ${stats.failed}，跳过 ${stats.skipped}`)
  return stats
}

export { doMYSSign }
