import { doMYSSign } from './src/MYS/index.js'
import { doCloudSign } from './src/MihoyoCloud/index.js'

async function main() {
  const total = { configured: 0, success: 0, already: 0, failed: 0, skipped: 0 }
  const tasks = [
    ['Genshin', doMYSSign], ['StarRail', doMYSSign],
    ['CloudYS', doCloudSign], ['CloudSR', doCloudSign]
  ]
  for (const [game, run] of tasks) {
    try {
      const result = await run(game)
      if (result.configured) total.configured += 1
      total.success += result.success
      total.already += result.already
      total.failed += result.failed
      total.skipped += result.skipped
    } catch (error) {
      total.failed += 1
      console.error(`[${game}] 任务异常（${error.name || 'Error'}）`)
    }
  }
  console.log(`任务汇总：成功 ${total.success}，已签到 ${total.already}，失败 ${total.failed}，跳过 ${total.skipped}`)
  if (!total.configured) console.error('未配置 MYS_COOKIES、GENSHIN_TOKENS 或 STARRAIL_TOKENS')
  if (total.failed > 0 || !total.configured) process.exitCode = 1
}

main().catch(error => {
  console.error(`程序异常（${error.name || 'Error'}）`)
  process.exitCode = 1
})

