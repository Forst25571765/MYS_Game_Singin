import axios from 'axios'

export const calls = []
let handler = () => { throw new Error('Unexpected offline request') }

export function respondWith(callback) {
  calls.length = 0
  handler = callback
}

axios.defaults.adapter = async config => {
  calls.push(config)
  return { status: 200, statusText: 'OK', headers: {}, config, data: await handler(config) }
}

const scenario = process.env.MYS_OFFLINE_SCENARIO
if (scenario) {
  respondWith(config => {
    const path = new URL(config.url).pathname
    if (scenario === 'expired') return { retcode: -100, message: '登录状态失效' }
    if (scenario === 'cloud-only') {
      if (path.endsWith('/wallet/wallet/get')) {
        return { retcode: 0, message: 'OK', data: { free_time: { free_time: 15 }, total_time: 15 } }
      }
      if (path.endsWith('/listNotifications')) return { retcode: 0, message: 'OK', data: { list: [] } }
    }
    if (scenario === 'already') {
      if (path.endsWith('/getUserGameRolesByCookie')) {
        return { retcode: 0, message: 'OK', data: { list: [{ game_uid: 'offline-role', region: 'offline-region' }] } }
      }
      if (path.endsWith('/info')) return { retcode: 0, message: 'OK', data: { is_sign: true } }
    }
    throw new Error('Unexpected offline scenario request')
  })
}
