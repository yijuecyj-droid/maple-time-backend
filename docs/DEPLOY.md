# 后端部署(Render)

仓库根目录的 `render.yaml` 已写好全部配置,用 Render 的 **Blueprint** 一键部署。

## 一键部署

1. 把本项目推到 GitHub(见 `docs/GIT.md` 或上线清单)。
2. Render Dashboard → **New → Blueprint** → 选这个仓库 → Apply。
3. Render 会按 `render.yaml` 自动创建:
   - Web Service `maple-time-api`(Node,新加坡区,Starter 方案)
   - 1 GB 持久磁盘挂在 `/var/data`(SQLite 存这里,重新部署不丢)
   - 健康检查 `GET /health`
4. 部署时会提示填 `CORS_ORIGIN`——**前端还没部署就先随便填一个占位**
   (如 `https://example.com`),等前端上线后再改成真实网址。
5. 部署成功后得到后端网址:`https://maple-time-api-xxxx.onrender.com`。
   浏览器打开 `<后端网址>/health`,看到 `{"status":"ok"}` 即成功。

> 费用:持久磁盘需要付费实例。Starter 约 US$7/月,磁盘约 US$0.25/GB/月。
> Free 方案没有磁盘,数据会在重启/休眠后丢失,只适合临时演示。

## 环境变量

| 变量 | 值 | 说明 |
|---|---|---|
| `NODE_ENV` | `production` | 关闭开发用的 `/dev/settle` 接口 |
| `REPO` | `sqlite` | 使用 SQLite 存储 |
| `DB_PATH` | `/var/data/maple-time.sqlite` | 必须在磁盘挂载目录内 |
| `CORS_ORIGIN` | `https://你的前端.vercel.app` | 前端网址;多个用逗号分隔;末尾 `/` 会自动去掉 |
| `SETTLEMENT_INTERVAL_MINUTES` | `60` | 每隔多久自动结算一次 EXP |
| `HOLD_DAYS` | (不设 = 7) | EXP 结算延迟天数。给朋友试用演示时可设 `0` |
| `PORT` | Render 自动提供 | 无需设置 |

## 等级 EXP 的运行方式(上线前修复过的要点)

- **订单是唯一可信来源。** 每次结算都从数据库里的订单重建等级状态,所以:
  重新部署后 EXP 不丢;先完成后评分,5 星加成照样算;退款单自动排除。
- **自动结算。** 服务启动时结算一次,之后每 `SETTLEMENT_INTERVAL_MINUTES` 分钟一次。
  结算是幂等的,重复执行不会重复加 EXP。
- **7 天延迟期**仍然有效(防作弊)。完成订单后 EXP 要等 7 天 + 下一次结算才到账。

## 验证

1. 访问 `<后端网址>/health` → `{"status":"ok"}`。
2. Render → Logs 看到:
   `[settlement] startup (restored N completed order(s))` 和
   `Maple Time API listening at http://0.0.0.0:10000`。
3. 前端上线后完整走一遍:开村 → 发摊位 → 下单 → 完成 → 评分 → 看等级。
4. 在 Render 点 **Manual Deploy** 重新部署,确认之前的用户和摊位还在(磁盘生效)。

## 备份

SQLite 就是一个文件。早期建议每周在 Render Shell 里执行
`cp /var/data/maple-time.sqlite /var/data/backup-$(date +%F).sqlite`,
正式有用户后改为自动备份到对象存储。
