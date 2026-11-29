# RMUC 2027 阵地争夺教材：规则与演示同步验收

## 背景与来源

本轮在 PR #718 原 head `f2a4f48d94b659f0bf0a1aa2d3939dddd34991eb` 上迭代，保留八个知识点、现有场地/机器人、比赛 UI、移动、裁判和学习进度接口，不引入独立教学场景或规则状态。

- [官方规则中心](https://bbs.robomaster.com/wiki/20204847/1969149?source=7)：Ego Lite 实际确认中文版 V1.0.0（2026-10-15）。
- 核对本机保存的原始官方 PDF，SHA-256：`9e2eed9295536c6fd547b62d634df1d5e70a2e1e2250e5dff3521d557e5d54be`，与[既有裁判规则审计](../rmuc-2027-referee-coverage.md)一致。对教材 19 段摘录逐条比对原始 PDF 页；仅消除排版空白、表格单元格用换行连接。
- 原始 PDF 的印刷页比 PDF 物理页少 1；页面链接按物理页跳转。表5-20、表5-21、图4-34、图5-23直接裁切原始 PDF，保留完整表头、内容、图例与图题。
- 答疑沿用此前审计保存的 2026-11-27 官方记录。依据题号核对木鸢队镜像所链接的原始轻流记录 ID；页面实际链接到[官方公示面板](https://qingflow.com/appView/g79clgn1kk02/shareView/g79clh9dkk02)对应记录，不将镜像视为官方发布主体。并未逐条重新打开轻流记录验证可访问性。

## 根因与实现

- 原有教学边界将地形高度夹进规则区域高度区间，容易把不属于检测区的面画成检测区；原边界还会因控制方切换而变红。现有裁判检测基于 `rmuc-3d-zones.ts` 中的区域多边形和高度区间。
- 检查实际 GLB 源模型的坐标变换：根节点绕 X 轴旋转 -90°，以边界中心和平面底部归一化，沿用现有米制场地；`createArenaTerrain` 依据实际世界坐标源三角形构造支撑高度。新增 `zoneSurface` 对原始 CAD 网格按同一 `ARENA_ZONES` 的多边形和高度范围裁切，避免强行夹高；用半透明填色和细边界表达固定蓝侧物理位置。未移动检测坐标。
- 区域几何本身仍为既有 GLB 与官方图表校准的仿真估计：本轮未找到原始 STEP 文件，且官方资料未给出逐块 RFID 实测检测边界。不能将显示区域解释为真实硬件检测的绝对边界。裁切后利用既有支撑高度筛除明显埋在上层下面的面，局部高度采样仍存在 0.1 m 分辨率限制。
- 删除教学厚矩形标签及随控制权变化的边界颜色；保留普通比赛既有标签。教学使用同一场景中的屏幕投影标注、细引线和投影机器人包围范围的避让。仅弱化无关机器人的渲染材质，离开教学时恢复原材质；不修改真实 CAD、机器人几何、碰撞或裁判。
- `zoneActivated` 复用原有裁判接触/失效与虚弱判定，控制激活与增益启用分开；激活光环与固定区域填色互不替代。段落高亮从现有 `ArenaStatus` 派生，无独立计时或规则状态。
- 教材原文、解释、触发、效果、误解、观察和操作分离。完整连续演示和暂停/重播不变，无强制滚动。

## 规则更新定位

在 `rmuc-outpost-textbook.ts` 的 `OUTPOST_RULES`、`OUTPOST_FAQ` 更新来源；各知识点直接引用条目。以下是现有裁判和演示对应关系（文件均在 `internal/frontend/app/lib`）：

| 规则 | 教材知识点 | 实际实现 |
| --- | --- | --- |
| §4.3.2.4、§5.6.2、表5-20 | 认识前哨阵地 | `rmuc-3d-zones.ts`、`rmuc-3d-match.ts:territoryStatus` |
| §5.6.4.1/4/6 | 激活、增益、争夺、恢复、实践 | `rmuc-3d-match.ts:zoneActivated/activeZone/robotDefense`；`rmuc-3d-scene.ts:teachingMetrics` |
| §5.6.2 表5-21 | 临时控制、争夺、恢复、建筑、实践 | `rmuc-3d-match.ts:territoryDirection/territoryStatus`；`rmuc-3d-scene.ts:advanceTerritoryLesson` |
| §5.6.1 | 临时控制与基地保护、前哨站击毁重建 | `rmuc-3d-match.ts:damageTarget`；现有建筑状态 |
| 图5-23、图4-34 | 空间辨认 | `rmuc-3d-terrain.ts:zoneSurface`；`rmuc-3d-teaching-visual.ts:createTerritoryTeachingVisuals` |

## 反向论证与取舍

| 反例 | 本轮处理与残余限制 |
| --- | --- |
| 原文优先可能增加阅读负担 | 仅摘录与当前点相关条款；大图和表可展开。正文保持自主阅读，长原文仍可能需要滚动。 |
| 弱化可能损害空间认知 | 保留完整真实场地和全部机器人；仅弱化无关机器人材质，建筑与地形保持真实。 |
| 半透明填色易被当作硬件绝对边界 | 明示仿真近似，引用死区/延迟原文；不声称实测精度。 |
| 标注避让仍可能遇到遮挡 | 以实体/区域锚点投影并避让机器人包围范围、已有标注；无法安全放置时隐藏。驾驶时不显示无关区域标签。 |
| 连续演示可能错过瞬时规则 | 保留暂停和重播；争夺、失效、回退使用真实状态高亮；记录关键帧供复查，不增加预设事件状态。 |
| 联动引入第二套状态 | 原文高亮直接派生现有实时状态；图形不参与碰撞/裁判；不增加持久化状态。 |

## 实际验收

- `pnpm run typecheck`：通过。
- `pnpm run test`：864 通过，3 跳过，0 失败（共 867 项）；新增实际 CAD 三角裁切与统一来源索引测试。
- `pnpm run build`：通过；本地生产构建预览端口 4718。
- Ego Lite 实际打开生产构建（1184×721 CSS 视口），完成八个知识点浏览、图表加载、七个连续自动演示及第八节键盘实践。所有八个知识点的页面记录均显示同一 canvas，canvas 数量为 1，页面无横向溢出。关键状态截图来自真实页面，不是概念图。
- 实际观察：争夺时进度 1.8s，红方离开后失效延迟期间仍暂停在 1.8s，失效后回退到 1.6s，最后 0s。前哨站 1000→0→500 HP，并实际转为红方完全控制。实践实际取得红方临时控制并撤离，恢复蓝方完全控制；捕获和恢复原文高亮均核对。
- 本轮只验证本地生产构建，不声称登录后的服务端进度落库、移动端触控、生产部署或线上表现已验证。

## 修改前后

旧版本截图均来自 PR #718 原有实际验收资料；新版“完整阅读”截图展开官方图表，“运行状态”截图保留当时真实演示画面。

| 知识点 | 修改前 | 修改后完整阅读 | 修改后运行状态 |
| --- | --- | --- | --- |
| 前哨站与中央高地 | [旧版](../rmuc-textbook-qa-20261128/final/01-field.png) | [完整页面](01-field-reading.jpg) | [实时画面](01-field-finished.jpg) |
| 有效激活与失效延迟 | [旧版](../rmuc-textbook-qa-20261128/final/02-activation.png) | [完整页面](02-activation-reading.jpg) | [实时画面](02-activation-finished.jpg) |
| 增益效果与控制资格 | [旧版](../rmuc-textbook-qa-20261128/final/03-benefit.png) | [完整页面](03-benefit-reading.jpg) | [实时画面](03-benefit-finished.jpg) |
| 取得临时控制 | [旧版](../rmuc-textbook-qa-20261128/final/04-capture.png) | [完整页面](04-capture-reading.jpg) | [实时画面](04-capture-finished.jpg) |
| 双方争夺、暂停与回退 | [旧版](../rmuc-textbook-qa-20261128/final/05-contest.png) | [完整页面](05-contest-reading.jpg) | [实时画面](05-contest-paused.jpg) |
| 恢复完全控制 | [旧版](../rmuc-textbook-qa-20261128/final/06-recovery.png) | [完整页面](06-recovery-reading.jpg) | [实时画面](06-recovery-finished.jpg) |
| 前哨站击毁与重建 | [旧版](../rmuc-textbook-qa-20261128/final/07-building.png) | [完整页面](07-building-reading.jpg) | [实时画面](07-building-finished.jpg) |
| 自主完成占领与恢复 | [旧版](../rmuc-textbook-qa-20261128/final/08-practice.png) | [完整页面](08-practice-reading.jpg) | [实时画面](08-practice-result.jpg) |


关键状态：[争夺暂停](05-contest-paused.jpg) · [激活失效延迟](05-contest-expiry.jpg) · [进度回退](05-contest-rollback.jpg) · [建筑击毁](07-building-destroyed.jpg) · [建筑重建](07-building-finished.jpg) · [自主取得临时控制](08-practice-capture.jpg) · [自主完成](08-practice-result.jpg)。

- [修改前连续录像](../rmuc-textbook-qa-20261128/final/textbook.mp4)
- [修改后连续录像](textbook.mp4)（同一本地生产构建，另用 Chrome CDP 实际连续录屏，以真实帧时间戳编码，1671 帧、97.3 秒；Ego Lite 用于实际页面和交互验收）
- [录像操作与状态记录](recording-trace.json)
- 逐张截图同名 JSON 保存实际页面状态、规则高亮、场景身份与观察记录。

## 状态

保持 Draft，不合并、不部署；等待用户亲自审核。
