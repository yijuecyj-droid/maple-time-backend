# Maple Time 上线清单(你本人操作,约 30–45 分钟)

代码部分已全部准备好并测试通过:
后端 `npm test` 59/59 · 前端 `npm test` 27/27 · 生产构建成功 · 重启后 EXP 保留已实测。
下面每一步都需要你自己的账号,按顺序做即可。

---

## 第 0 步:先在你 Mac 上跑一次测试(2 分钟)

打开「终端」:

```bash
cd ~/Downloads/maple-backend && npm test
cd ~/Downloads/maple-frontend && npm test
```

两边最后都应显示 0 failed。

---

## 第 1 步:推到 GitHub(10 分钟)

1. 登录 github.com → 右上角 **+** → **New repository**,建两个**私有(Private)**仓库:
   `maple-time-backend`、`maple-time-frontend`(不要勾选添加 README)。
2. 终端执行(把 `你的帐号` 换成你的 GitHub 用户名):

```bash
cd ~/Downloads/maple-backend
git init && git add -A && git commit -m "Maple Time backend: ready to deploy"
git branch -M main
git remote add origin https://github.com/你的帐号/maple-time-backend.git
git push -u origin main

cd ~/Downloads/maple-frontend
git init && git add -A && git commit -m "Maple Time frontend: ready to deploy"
git branch -M main
git remote add origin https://github.com/你的帐号/maple-time-frontend.git
git push -u origin main
```

> 第一次 push 会要求登录 GitHub。若提示要 token:GitHub → Settings →
> Developer settings → Personal access tokens 生成一个,粘贴当密码。
> 也可以直接让 Codex 帮你执行这一步。

---

## 第 2 步:部署后端到 Render(10 分钟)

1. 用 GitHub 登录 render.com。
2. **New → Blueprint** → 选 `maple-time-backend` → Render 读取 `render.yaml`。
3. 提示填 `CORS_ORIGIN` 时,**先填占位** `https://example.com`(前端还没上线)。
4. 确认方案 Starter(约 US$7/月,含持久磁盘才能保存数据)→ **Apply**。
5. 等 3–5 分钟,状态变 **Live**。复制网址,形如
   `https://maple-time-api-xxxx.onrender.com`
6. 浏览器打开 `<后端网址>/health` → 看到 `{"status":"ok"}` ✅

---

## 第 3 步:部署前端到 Vercel(5 分钟)

1. 用 GitHub 登录 vercel.com → **Add New → Project** → 导入 `maple-time-frontend`。
2. 自动识别 Vite,不用改。展开 **Environment Variables**,添加:
   `VITE_API_BASE` = 第 2 步的后端网址
3. **Deploy** → 得到前端网址,形如 `https://maple-time-xxxx.vercel.app`

---

## 第 4 步:让前后端互相认识(2 分钟)

Render → `maple-time-api` → **Environment** → 把 `CORS_ORIGIN` 改成第 3 步的前端网址
→ **Save Changes**(会自动重新部署,等 Live)。

---

## 第 5 步:上线验收(用两台手机)

| # | 动作 | 预期 |
|---|---|---|
| 1 | 手机 A 打开前端网址 → 卖 → 开村 → 发一个摊位 | 摊位出现在「我的摊位」 |
| 2 | 手机 B 打开同一网址 → 买 | **看得到手机 A 的摊位** |
| 3 | 手机 B → 预约 → 完成 → 打 5 星 | 显示感谢 🎉 |
| 4 | 手机 A 刷新页面 → 卖 | **村庄还在** |
| 5 | 手机 A → 查看等级 | EXP 等延迟期后到账(见下) |

**想立刻看到 EXP 涨(演示用):** Render → Environment 加
`HOLD_DAYS=0`、`SETTLEMENT_INTERVAL_MINUTES=5` → 保存。
完成订单后最多 5 分钟 EXP 到账。正式运营前改回(删掉 `HOLD_DAYS`)。

全部打勾 → 把网址发出去,第一批真实用户就可以进来了 🍁

---

## 这一轮上线前修复了什么(给团队/Codex 参考)

| 问题 | 不修会怎样 | 修复 |
|---|---|---|
| 等级状态只在内存 | 每次重新部署,所有人等级归零 | 启动时从数据库订单重建 EXP |
| 生产环境没有定时结算 | EXP 永远停在"待结算" | 启动时 + 每 60 分钟自动结算(幂等) |
| 订单"完成时"就送入引擎 | 先完成后评分,5 星加成拿不到 | 结算时读取订单最新状态(含评分) |
| 买家页只显示本浏览器的摊位 | 别人的手机上"镇上很安静",市场不成立 | 新增 `GET /listings` 摊位广场 |
| 纯买家无法下单 | 不开村就不能预约 | 首次预约时自动创建买家身份 |
| 身份只在内存 | 刷新页面,村庄"消失" | 身份存在浏览器里,刷新可恢复 |
| `tsx` 是开发依赖 | 生产环境装不上,服务起不来 | 构建命令 `npm ci --include=dev` |
| 无健康检查 | 平台无法判断服务是否存活 | `GET /health` |

## 已知限制(下一阶段)

- **身份只存在当前浏览器**:换手机/清缓存就是新身份。下一步做手机号或 Google 登录。
- **支付、实名、AI 助理**尚未接入——目前"完成订单"是双方点按钮,没有真实收款。
  在接入支付前,请只给朋友/种子用户做体验测试,不要用于真实交易。
- **合规**:agents 分成机制与 PDPA 数据收集,正式开放前仍需本地律师审阅。
