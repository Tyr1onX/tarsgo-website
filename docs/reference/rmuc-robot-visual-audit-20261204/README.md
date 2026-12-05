# RMUC 四车型视觉审核（2026-12-04）

基线：PR #727 的 749c42e。独立整改分支，未合并、未部署。

## 本次修改
- 03、04 原始 LI01 灯条分别对应装配节点 NAUO127、NAUO112。按原始透光件连通几何拆分壳体和发光件，保留全部原三角面与坐标；仅透光件随阵营及灯光状态变化。
- 01 概念模型按历史照片加入转向轮组及可见支架；07 保留舵轮。修正缩放后轮组线速度与转动半径换算；保留每车 30 个预览网格上限。
- 独立 Vite 本地审核入口复用正式模型、灯光和关节更新函数；无新增生产路由。运动为查看器演示，不是完整比赛仿真。
- 旧 GLB 和无调用方的重复灯光实现已删除。

## 本地交互
在 internal/frontend 中执行 pnpm exec vite --config tools/rmuc-model-review.config.mjs，访问 http://127.0.0.1:4797/tools/rmuc-model-review.html。

## Ego Lite 证据
- [03 整改前](03-before-iso.png) / [整改后](03-after-iso.png)
- [04 整改前](04-before-iso.png) / [整改后](04-after-iso.png)
- [LI01 阶段同条件对比：前](lineup-before.png) / [后](lineup-after.png)
- [最终同尺度](final-lineup.png)
- 红方：[正](red-front.png)、[后](red-rear.png)、[左](red-left.png)、[右](red-right.png)；蓝方：[正](blue-front.png)、[后](blue-rear.png)、[左](blue-left.png)、[右](blue-right.png)。
- [运动预览录屏](motion-demo.webm)：前进、后退、横移、斜移、旋转、云台和停止。
- [LI01 阶段性能](viewer-metrics.json)、[最终查看器性能](final-viewer-metrics.json)、[资源释放](viewer-release.json)。

同条件 LI01 阶段暖缓存首帧 163 → 145.7 ms，约 60 FPS，347315 三角面不变；最终查看器首帧 178.4 ms，约 60 FPS，347923 三角面。释放后 geometry=0、texture=0，WebGL context lost=true。以上不是正式游戏冷启动数据。

## 实测
pnpm test：874 项，871 通过、3 跳过、0 失败；pnpm typecheck、pnpm build 成功。

## 边界
01/07 为历史照片参考的概念模型，非完整 CAD。03/04 历史照片与现有 CAD 的底盘类型标签存在不一致，未擅自交换身份。03 原始装配为折叠姿态，原始总包围盒还包含异常参考几何，缺少经核实的展开姿态，不整体放大。此前转换明确排除发射及供弹等内部结构，完整外观及游戏实际视角下的遮挡、编号可读性、发射表现、AI 和碰撞仍需独立验收。红蓝四视图是审核工具证据，不代替正式战场全流程。远程 CI、完整教材和账户持久化回归以实际运行结果另记。
