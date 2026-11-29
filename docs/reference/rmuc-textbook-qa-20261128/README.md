# 前哨交互式教材样板 · 最终页面审核

[连续操作录像（MP4，97.1 秒，1440×1000）](final/textbook.mp4)

以下为最终生产构建在 Ego Lite 中实际打开并截取的完整页面（含滚动范围内全部正文、规则依据和实时演示），非效果图。

| 知识点 | 完整页面 |
|---|---|
| 4.1.1 前哨站与中央高地 | [截图](final/01-field.png) |
| 4.1.2 有效激活与失效延迟 | [截图](final/02-activation.png) |
| 4.1.3 增益效果与控制资格 | [截图](final/03-benefit.png) |
| 4.2.1 取得临时控制 | [截图](final/04-capture.png) |
| 4.2.2 双方争夺、暂停与回退 | [截图](final/05-contest.png) |
| 4.2.3 恢复完全控制 | [截图](final/06-recovery.png) |
| 4.3.1 前哨站击毁与重建 | [截图](final/07-building.png) |
| 4.3.2 自主完成占领与恢复 | [截图](final/08-practice.png) |

辅助画面：[目录](final/00-catalog.png)、[自主阅读](final/09-reading.png)、[暂停争夺](final/05-contest-paused.png)、[击毁瞬间](final/07-building-destroyed.png)、[实践临时控制](final/10-practice-capture.png)、[实践结果](final/11-practice-result.png)。

## 最终验证（2026-11-29）

- 同步 main ffe1fbd 后重新执行 pnpm typecheck、pnpm test（862 通过、3 跳过、0 失败）、pnpm build、node --check 浏览器测试脚本，均通过。
- Ego Lite 1184×721 桌面视口：八页各有章节、小节、知识点标题、六项完整讲解和实时演示；七个独立演示均运行到结束；实践实际取得临时控制并恢复完全控制；上下节、滚动阅读、暂停、继续、重播实测通过。八页切换前后 canvas、WebGL 上下文与 renderer 同一，初始化次数始终为 1。旧提示栏未渲染。
- [实践状态记录](final/practice-result.json)、各知识点同名 JSON 记录真实页面正文和演示最终状态。[连续录像记录](final/recording-trace.json)：独立 Chrome 实例通过 CDP 连续采集 1604 帧，按原时间戳编码为 15fps、97.1 秒、无音轨；从实体控制台进入课程目录、打开各知识点、播放与暂停、实践完成。没有用静态截图拼接成演示。
- 本地浏览器使用访客 API 401 夹具；登录持久化和数据库回归以新 Head CI 为准。前哨击毁演示明确使用现有虚拟裁判的命中检测输入，不模拟物理弹道。未开展真人学习效果验收，本次只交付教材样板供用户亲自审核。
- 先前全屏提示栏版本验收资料仅作历史记录，不代表当前页面。保持 Draft，不合并、不部署。
