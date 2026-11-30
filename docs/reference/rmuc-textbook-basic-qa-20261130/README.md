# 第二章：基础操控 — 实机浏览器验收（2026-11-30）

产品代码：`32fe4b1`。截图和录像均来自该版本的生产构建，不是设计稿。

## 八个知识点

| 知识点 | 完整页面 | 演示结束 / 实践结果 |
| --- | --- | --- |
| 自由探索与飞行视角 | [截图](01-reading.jpg) | [截图](01-finished.jpg) |
| 全局视角与机器人视角 | [截图](02-reading.jpg) | [截图](02-finished.jpg) |
| 选择机器人与接管权限 | [截图](03-reading.jpg) | [截图](03-finished.jpg) |
| 底盘移动与方向控制 | [截图](04-reading.jpg) | [截图](04-finished.jpg) |
| 云台转向与瞄准 | [截图](05-reading.jpg) | [截图](05-finished.jpg) |
| 发射与命中 | [截图](06-reading.jpg) | [截图](06-finished.jpg) |
| 读懂比赛界面 | [截图](07-reading.jpg) | [截图](07-finished.jpg) |
| 独立完成基础操控 | [截图](08-reading.jpg) | [截图](practice-result.jpg) |

## 连续操作录像

[70.35 秒 MP4（1280×888）](textbook.mp4) · [原始操作轨迹](recording-trace.json)。独立 Chrome CDP 会话从目录进入、阅读、播放七节，到真实键鼠完成综合实践；连续捕获 1204 帧，按实际时间戳编码。

[到达目标区域](practice-arrived.jpg) · [实际命中](practice-hit.jpg) · [退出并完成](practice-result.jpg)。演示与实践共用原有控制、物理、弹道和裁判。观看演示不授予完成状态。

## Ego Lite 验收

- 桌面 1184×721：八节完整页面、七节真实演示；底盘绕过实际障碍机器人，射击演示实际扣除 20 HP；[暂停](04-paused.jpg) 时位置与计时均冻结；画布实例不变、初始化次数 1。
- 移动端 390×844 触控仿真：[探索](mobile-explore.jpg)、[飞行](mobile-flight.jpg)、[驾驶](mobile-driving.jpg)、[到达](mobile-arrived.jpg)、[命中](mobile-fire.jpg)、[完成](mobile-completed.jpg)。实际触控操作命中 24 HP，step 6，退出接管；没有横向溢出。非物理手机测试。
- 第一章：[倒计时暂停](regression-countdown-paused.jpg)、[重播](regression-countdown-replay.jpg)、[结算](regression-intro-outcome.jpg)，四节演示均完成。
- 第四章：[七节演示轨迹](regression-outpost-demos.json)、[争夺暂停](regression-contest.jpg)、[建筑](regression-building.jpg)、[自主占领及恢复](regression-outpost-practice.jpg)。跨章节保持同一画布和一次初始化。

## 规则及边界

沿用原官方规则索引，核对 V1.0.0 PDF 原文（操作手 p21、步兵发射 p23、哨兵控制 p25、经济 p75、发射扣除 p76）。模拟器按键、摄像机、合成枪口与目标标记不冒充官方规则；练习采用明示的初始位置和 20 发允许发弹量预设，碰撞与弹道使用既有仿真。

## 自动化验证

- typecheck、生产 build、全量前端测试 864 通过 / 3 跳过 / 0 失败、diff check 通过。
- [CI #46371743795](https://github.com/Tyr1onX/tarsgo-website/actions/runs/46371743795)：verify 成功；86 项数据库测试通过（零跳过）；原 DOM 序列化阻塞已越过，浏览器在新测试的负数俯仰角表达式出现语法错误。后续提交仅修正该表达式和确保实际鼠标命中可见画布，未延长超时或跳过测试。
- 本地预览是访客模式，真实实践完成已验证，登录后保存与跨账号隔离由远程浏览器测试验证，不能把本地访客结果当成持久化通过。

未真人教学评估；未部署。
