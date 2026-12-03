# 第三章：生存与资源 — 浏览器验收（2026-11-30）

产品主体提交：`17bbc7a`；本目录所在提交另修复热量曲线采样，重新执行生产构建及热量演示，未改裁判、弹道或物理。截图和录像来自实际生产构建本地预览。

## 十个知识点

| 知识点 | 完整页面 | 结束状态 | 实际结果 |
|---|---|---|---|
| 3.1.1 生命值、伤害与战亡 | [页面](resource-health-page.jpg) | [结果](resource-health-result.png) · [状态](resource-health-trace.json) | 50 HP 实际受到弹道伤害直至战亡 |
| 3.1.2 补给区与生命值恢复 | [页面](resource-supply-page.jpg) | [结果](resource-supply-result.png) · [状态](resource-supply-trace.json) | 80→146 HP；实际补给 +66，后勤系数 0.75 |
| 3.1.3 战亡、复活与复活增益 | [页面](resource-revive-page.jpg) | [结果](resource-revive-result.png) · [状态](resource-revive-trace.json) | 实际战亡两次，读条复活、补给解除虚弱、付费复活；800→700 金币，恢复 200 HP |
| 3.2.1 金币获取与资源分配 | [页面](resource-coins-page.jpg) | [结果](resource-coins-result.png) · [状态](resource-coins-trace.json) | 实际定期收入、远程兑换；800→900→750 金币，到账 100 发 |
| 3.2.2 允许发弹量与兑换机制 | [页面](resource-ammo-page.jpg) | [结果](resource-ammo-result.png) · [状态](resource-ammo-trace.json) | 远程 100 发、现场 10 发，实际射击消耗 1 发，剩余 109 发 |
| 3.3.1 枪口热量与冷却 | [页面](resource-heat-page.jpg) | [结果](resource-heat-result.png) · [状态](resource-heat-trace.json) | 五次真实发射，热量峰值 40.4 / 上限 40，冷却到零解除锁定 |
| 3.3.2 底盘功率与缓冲能量 | [页面](resource-power-page.jpg) | [结果](resource-power-result.png) · [状态](resource-power-trace.json) | 普通移动、加速消耗、真实断电及恢复移动 |
| 3.4.1 经验获取与等级提升 | [页面](resource-xp-page.jpg) | [结果](resource-xp-result.png) · [状态](resource-xp-trace.json) | 真实命中 20 HP，469→550 经验，200→225 HP 上限 |
| 3.4.2 性能选择与成长上限 | [页面](resource-performance-page.jpg) | [结果](resource-performance-result.png) · [状态](resource-performance-trace.json) | 两种实际性能配置对照，未装配时实际等级上限 5 |
| 3.5.1 独立完成战斗资源循环 | [页面](resource-practice-page.jpg) | [结果](resource-practice-result.png) · [状态](resource-practice-trace.json) | 桌面实际命中 20 HP、恢复 60 HP、兑换 10 发，结束 160 HP / 14 发 / 790 金币 |

## 关键状态与连续录像

- [连续操作 MP4](textbook.mp4)：独立 Chrome CDP 对主体提交的同一生产构建连续实际操作，3637 个原始采集帧，按实际时间戳编码为 158.70 秒、1440×1000；从打开教材、九节演示到实际键鼠完成综合实践。[原始操作轨迹](recording-trace.json)。录像中的热量曲线为即时采样修复前的版本；最终热量以本目录更新后的截图及轨迹为准。
- [补给进入](resource-supply-stage-1.png)、[补给退出](resource-supply-stage-2.png)、[读条复活](resource-revive-stage-2.png)、[立即复活](resource-revive-stage-8.png)、[热量锁定](resource-heat-stage-1.png)、[底盘断电](resource-power-stage-3.png)、[升级](resource-xp-stage-1.png)。
- [桌面实践命中](resource-practice-hit.png)、[补给](resource-practice-supply.png)、[完成](resource-practice-result.png)。完成依据为实际命中、有效补给区域内自然回血、真实弹量兑换到账及重新具备战斗能力，不以播放完毕授予。

## Ego Lite 实际验收

- 桌面：九节演示完成、独立实践完成，逐节截图及实际状态已保存；同一 canvas，初始化次数 1。
- 移动端：390×844 浏览器触控仿真，通过实际触控瞄准、开火、摇杆撤回、兑换操作完成；实际累计命中 120 HP、自然回血 80 HP、兑换 10 发，结束 160 HP / 10 发。无横向溢出；同一 canvas、初始化次数 1。[命中](mobile-hit.png) · [补给](mobile-supply.png) · [完成](mobile-complete.png) · [轨迹](mobile-trace.json)。
- 跨章节代表性演示回归：第四章建筑、第三章性能、第一章结算、第二章射击均实际完成，canvas、WebGL 上下文、renderer 身份保持，初始化一次。[记录](regression-trace.json)。第三章全九节及实践另外逐节验收；已有三章完整自动化回归以新 head 的 CI 为准。
- 热量即时采样修复后重新运行真实五次发射：峰值 40.4、上限 40，最终热量 0、锁定解除、剩余弹量 25；仅采样观察值，不更改裁判或结算规则。

## 规则与架构边界

核对 RMUC 2027 V1.0.0 规则原文及既有官方答疑快照，23 段原文、10 个整页图表加入统一索引。沿用同一场地、控制器、碰撞、弹道、裁判、账号进度 API；初始生命、金币、弹量、经验、时间等教学预设明确标注。后续结果由真实裁判产生，不以硬件模拟冒充正式比赛。功率需求为训练模型估算，未改变底盘速度或仿真步长。

## 测试与教材进度

- 最终 typecheck、全量前端测试（864 通过 / 3 既有跳过 / 0 失败）、生产构建、diff check 通过。
- 上一轮 CI #46373419709 的实际弹道命中失败已定位：演示角度固定而实践实际停止位置不同；用实际位置计算瞄准目标后仍使用真实鼠标与射击，修复提交 9270558。CI [#46375610850](https://github.com/Tyr1onX/tarsgo-website/actions/runs/46375610850) 全部通过，真实账号基础操控/前哨完成、保存、退出、恢复及隔离通过。
- 第三章加入独立同预算浏览器验收，九个真实演示断言、实践保存、重登恢复和跨账号隔离；本地访客验收不等同第三章账号持久化通过。新 head 远程 CI 以实际完成状态为准。
- 教材现开放第一章 4 节、第二章 8 节、第三章 10 节、第四章前哨 8 节，4/8 章、30 个已实现知识点。其他章节未提前计数。

未实体手机测试、未真人教学效果评估；未合并、未部署。
