# RMUC 场景复测

在 `internal/frontend` 执行，使用仓库锁定的前端依赖和本机 Ego Lite。测量页调用实际的 `mountArena`，不加载 React 外层页面、后端服务或线上账号。只在测试构建中插入计时器。用同一套脚本分别在基线版本和候选版本运行，每次更换代码都重启本地服务。

1. 运行 `node tools/rmuc-benchmark/serve.mjs`，服务只监听本机 46180 端口。
2. 先执行 `ego-browser skill`。在用于验收的 TaskSpace 中选择空闲测试页。以下示例中把数字和页面标签替换为本次的实际值。
3. 在另一个终端执行以下命令。每次采样使用新的输出目录。标签只用于命名，实际代码取自启动服务的工作树。

```sh
directory=$(mktemp -d)
printf '输出目录 %s\n' "$directory"
{
  printf '%s\n' 'const task=await taskSpace(SPACE_ID),p=task.page("p1")'
  printf '%s\n' "const directory='$directory',tag='candidate',mobile=false,soak=false"
  cat tools/rmuc-benchmark/measure.mjs
} | ego-browser nodejs
```

4. 改为 `mobile=true` 测试 844×390、DPR 2、触屏模拟。改为 `mobile=false,soak=true` 连续记录 63 个 10 秒窗口，比赛结算后重置并按同种子重开。测试时保持前台，关闭其他负载。完成后按浏览器指南结束测试空间，并停止本地服务。

## 指标

- 桌面为 1280×720、DPR 1，自动画质，种子 12345。静态全景和俯视主动请求重绘各 4 秒，空闲态本来按需绘制。自由飞行按 W 3 秒。接管红方 03，倒计时结束后前进 7 秒。重置后禁用导播，全景观察第 13 至 23 秒。各视角截图保存为 PNG。
- `ms` 取相邻渲染提交完成时刻差，跳过窗口首个跨界间隔。FPS 为 1000 除以平均间隔，1% Low 为 1000 除以最慢 1% 间隔的均值。P50、P95、P99 单位为毫秒。它们衡量场景提交节奏，不能代表显示器实际扫描或仿真步数。
- `cpu` 为渲染回调开始至提交结束的主线程墙钟时间，加上帧间固定步耗时 `sim`。它包含渲染提交 `submit`，不包含后续合成、浏览器其他任务或 React。GPU 取可用的 WebGL2 异步计时查询，跳过失效查询和自动画质占用的查询。无有效数据时为 null。
- `calls`、`tri` 和 `dpr` 为窗口均值。几何体和纹理取 Three.js 计数，`heap` 为浏览器可见 JS 堆 MiB，均不代表独立显存。`loaded` 为本机挂载至首帧提交毫秒数，包含本地模型读取、解码与场景初始化，不含网络部署和页面框架耗时。
- 将 `phase`、`seconds` 与每个窗口核对。结算窗口可能提前结束，必须保留。相同种子不会强制操作系统调度、键盘事件和渲染采样落在完全相同的毫秒。
