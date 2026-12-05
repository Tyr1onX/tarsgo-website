# RMUC 2027 场地视觉验收

以 #729 的 `31576f58` 为基线。三列取自 Ego Lite 下正式场景的实际画布输出，使用相同 1200 × 850 分辨率、相机位置、观察点和视场角。中间列使用基线的光颜色、光强和环境反射强度，关闭新增接地阴影。右列是正式场景默认显示。场地的几何、位置及加载的 GLB 保持原样。

| 视角 | 31576f58 | 新材质与法线、基线灯光 | 最终灯光与接地阴影 |
| --- | --- | --- | --- |
| 全场斜视 | [基线](baseline-overview.jpg) | [同光照](same-light-overview.jpg) | [成品](final-overview.jpg) |
| 地面和道路 | [基线](baseline-road.jpg) | [同光照](same-light-road.jpg) | [成品](final-road.jpg) |
| 中央区与机械结构 | [基线](baseline-central.jpg) | [同光照](same-light-central.jpg) | [成品](final-central.jpg) |
| 飞镖站外部 CAD | [基线](baseline-ramp.jpg) | [同光照](same-light-ramp.jpg) | [成品](final-ramp.jpg) |
| 07 接地阴影与标识 | [基线](baseline-sentry-contact.jpg) | [同光照](same-light-sentry-contact.jpg) | [成品](final-sentry-contact.jpg) |

[正式战场实际驾驶录像](arena-driving.mp4)记录了操控、云台转向及交还控制后的连续画面。[性能原始测量](battlefield-measurements.json)来自正式战场，同一台 Apple M5、Chrome 158（Ego Lite）、ANGLE Metal、DPR 1，同一个本地服务地址、禁用 HTTP 缓存、同种子 728 和同一对局视角。

| 项目 | 31576f58 | 整改后 |
| --- | ---: | ---: |
| GLB 传输（含响应头） | 34,438,621 B | 34,438,621 B |
| 冷启动首帧三次 | 1,195.4 / 1,118.1 / 1,080.7 ms | 1,849.4 / 1,026.9 / 1,098.7 ms |
| 冷启动首帧中位数 | 1,118.1 ms | 1,098.7 ms |
| 对局样本平均渲染帧率 | 39.88 FPS | 39.83 FPS |
| 首帧绘制调用 / 三角面 | 669 / 3,583,417 | 666 / 3,583,385 |
| 对局样本末帧绘制调用 / 三角面 | 461 / 1,716,052 | 462 / 1,716,068 |
| 首帧 GPU 几何体 / 纹理数 | 359 / 17 | 360 / 16 |
| 退出后几何体 / 纹理 / 程序数 | 0 / 0 / 0 | 0 / 0 / 0 |

两版退出后均移除画布并释放 WebGL 上下文。候选首轮冷启动出现 1,849.4 ms 的样本，三次测量不足以判定冷启动有改善。渲染帧率使用约 8.3 秒实际比赛画面。

## 证据与边界

- 现有 GLB 已把 STEP 中的 sRGB 配色转换至线性 `baseColorFactor`，如 `0.2` 对应 `0.0331`。保留阵营线条、文字和功能着色。用粗糙度单通道纹理表达地胶，PVC、坡面、护板及金属的材质分别设置。色调映射沿用 ACES。
- 既有表面报告按最近距离选择候选，背面、相邻图案和重叠面的采样可能选中不同物理面，且 FBX 与 GLB 的材质载入不同。内部对照同一网站 mesh 的面法线与顶点法线，静态场地抽样 135,706 个三角形，无反向样本。核心、机构及飞镖站 GLB 分别观察到 21、681、156 个反向样本。只在这三个机构装配的材质中修正反向的着色法线，保持原 CAD 网格及裁判射线。
- 剩余两点 `(-12.8,-7.1)`、`(12.8,7.1)` 的网站与 rm-map-tools 未打包发布件最高命中均约 1.727783 m，Unity 分别另命中约 1.832900 m 高的上层窄面。双面射线也复现了对应局部差异，排除了网站采样过滤及 Meshopt 法线编码导致高度变化。场地支撑保留已验证转换源的结果，可移动能量单元的排除也保留。
- 资料参考 [RoboMaster 2027 规则](https://bbs.robomaster.com/wiki/20204847/1969149)、[官方场地图纸发布](https://bbs.robomaster.com/article/1970956)、[rm-map-tools 转换源](https://github.com/hxyulin/rm-map-tools)、[社区 Unity 参考工程](https://github.com/diaofenyuan/RMUC_2027map_unity)及[赛事回放](https://www.bilibili.com/video/BV1mBVE6KE42/?t=320)。录像的光色受场馆灯、转播白平衡与曝光影响，本次按表面用途还原视觉层次。
