# 私有作业附件下载镜像

## 范围

仅成员提交的作业附件，1 MiB 至 512 MiB。教学资料、批改图片、其他上传不迁移。美国源站仍是唯一权威存储和鉴权入口；不新增数据库表，不修改上传分片协议。缓存不是备份。

- 主站在原权限校验、源文件打开成功后才探测镜像，探测限时 1.2 秒；命中才发出三分钟有效的签名 URL，未命中/异常走原文件。
- 已提交事务后的附件异步排队；启动后尝试最近 100 个、总计不超过 2 GiB 的历史附件；其他历史附件第一次访问时回源并尝试填充。单传输 worker、有界去重队列；队列满/同步失败不影响提交，后续下载可重新触发。
- 镜像仅接收服务端签发的读/写分离凭证，文件名不会用于磁盘路径，缓存落盘先写临时文件再原子提交。有效文件按最近访问淘汰，7 天未使用清理；8 GiB 总上限、12 GiB 文件系统可用空间保护，5 分钟检查一次。仅清理独立缓存目录中的键和临时文件，绝不清理备份。该预留不替代异机备份自身的容量检查。
- 保留 Range，镜像读不到文件时返回源站的鉴权链接；已取得重定向后若客户端网络不可达或下载中断，使用页面的「备用下载」，强制回源。原站带 Range 的请求也直接回源。凭证是短期 bearer 凭证，在过期前被分享会允许该文件访问，不进入公开缓存或代理访问日志。

## 启用条件与部署

默认关闭：不设置主站 ATTACHMENT_MIRROR_URL / ATTACHMENT_MIRROR_KEY 即保持原行为。

1. 验证下载域名的腾讯云大陆接入备案、DNS-only 解析、443 安全组和受信任 TLS 证书（含自动续期）。未核实前仅允许 loopback 测试，不发布 DNS、不同步真实数据。确保真实校园网可直接访问，不采用 Cloudflare 转发假装国内直连。
2. 从已验证的提交，在 internal/backend 下构建：CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o /tmp/jijia-attachment-mirror ./cmd/attachment-mirror。
3. 受控 SSH 上传并安装二进制到 /usr/local/bin/jijia-attachment-mirror（root:root, 0755），安装 scripts/attachment-mirror/jijia-attachment-mirror.service。以 root 创建 0600 的 /etc/jijia-attachment-mirror.env，写入 ATTACHMENT_MIRROR_ORIGIN=https://jijiamaster.com 以及 ATTACHMENT_MIRROR_KEY（使用 secrets.token_urlsafe(32) 生成的独立随机密钥，不进 Git、日志或客户端配置）。
4. systemctl daemon-reload && systemctl enable --now jijia-attachment-mirror；curl --fail http://127.0.0.1:18771/healthz 应返回 204。使用虚构文件验收签名、缓存命中、Range、失败回源。不得将真实成员文件用于测试。
5. 在满足第 1 步后，按 nginx.conf.example 安装独立 HTTPS 虚拟主机、nginx -t、reload。从主站与校园网络验证证书、下载测速及不可访问回源；禁止开启代理缓存、记录含签名的 URL 或使用不可信 TLS。
6. 在主站 /opt/jijia/app.env 配置 ATTACHMENT_MIRROR_URL=https://downloads.jijiamaster.com 和与节点相同的独立密钥，重建 app 容器使环境变量生效。源站健康与授权测试通过后再开放。先观察磁盘、备份、冷暖缓存速度，再扩大使用范围。

## 回退与排障

删除主站两个 ATTACHMENT_MIRROR_* 环境变量并重建 app 容器即可关闭；不影响原文件。可停止缓存节点。必要时在节点服务停止后，仅清理 /var/lib/jijia-attachment-mirror/cache（DynamicUser 的实际私有目录由 systemd 管理），不得删除源站上传或异机备份。轮换独立密钥时同步两端配置；短期不匹配只会回源。

本功能不自动办理备案、不自动创建 DNS 记录或申请证书。上线验收应比较真实用户网络与源站端到端的下载速度；仅 loopback/SSH 测试不能证明国内用户实际提速。
