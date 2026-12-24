# CipherVault

**端到端零知识加密密码保险箱（Web / PWA · Android · Chrome / Edge 扩展）**

> 本仓库仅用于托管 CipherVault **官方编译客户端、浏览器扩展安装包、版本校验摘要（SHA-256）及问题反馈**，不包含源代码。  
> **官网介绍页**：[中文](https://dingzhibo.github.io/ciphervault/home.html) · [English](https://dingzhibo.github.io/ciphervault/home.html?lang=en)

---

## 官方下载与入口

| 平台 | 下载 / 访问方式 |
| :--- | :--- |
| **产品官网（中 / 英）** | https://dingzhibo.github.io/ciphervault/home.html |
| **Web / PWA 网页版** | https://dingzhibo.github.io/ciphervault/ |
| **Android 原生客户端（APK）** | [直接下载最新版 CipherVault-android.apk](https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-android.apk) |
| **Chrome / Edge 浏览器扩展（ZIP）** | [直接下载最新版 CipherVault-chrome-edge-extension.zip](https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-chrome-edge-extension.zip) |
| **全部历史版本与 SHA-256 摘要** | https://github.com/dingzhibo/ciphervault/releases |

---

## 核心特性（v3.6）

- **多端无感同步与三路自动合并**：
  - Web / PWA 与 Chrome / Edge 扩展在打开、解锁与切回前台时自动静默拉取云端最新密文（断网优雅降级不阻塞使用）；
  - 手机与电脑修改不同账号时，保存撞上云端新版会自动基于共同祖先执行严格三路合并并推进版本；真正改到同一条账号发生冲突时，保留已填表单并提供一键「覆盖此条（保留其他账号）/ 另存副本保留两端 / 载入云端最新」。
- **桌面三栏自适应工作台与高频高效操作**：
  - 宽屏（`>= 1200px`）自动展开「左导航 + 中列表 + 右内联详情」三栏布局，支持 **舒适 / 紧凑 / 无明文表格** 三档密度切换与 34 款本地零外联平台图标；
  - 支持 **已置顶 / 带 2FA / 有附件 / 已超期 / 需打卡 / 日期未确认** 快捷筛选视图，常见修改（移入回收站、打卡、置顶、批量改分类/加标签）提供 **6 秒防冲突快捷撤销**。
- **4 步只读备份校验与 3 步安全改密向导**：
  - 恢复 `.vault.json` 升级为「选文件 → 只读解密校验（不覆盖即可验收备份可用性）→ 差异预览 → 确认恢复」；离线动态二维码换机（`CVQR1`）支持发送前帧数/单轮耗时预估与一键回退 `.vault.json`；
  - 内置 3 步向导式安全改密流程（生成/挑选候选密码 → 复制旧密并打开网站改密 → 确认生效后更新并留存历史），明确区分「外部换绑确认」与「本地绑定标签同步」。
- **纯离线动态二维码换机与轻量端到端加密附件**：
  - **离线动态分片二维码换机（`CVQR1`）**：零云端、零数据线、零明文！将 `AES-256-GCM` 密文二进制压缩切分为循环播放二维码，乱序补扫 + SHA-256 整体强校验；
  - **轻量端到端加密附件**：支持每条挂接 SSH `.pem` 私钥、恢复码截图、许可证等小文件（单文件 ≤ 128 KB、每条 ≤ 3 个、整库 ≤ 1.5 MB），超限图片本地自动压缩，受二次验证保护并支持 `has:file` 秒搜与冲突差异对比。
- **零知识本地加密与三层防御**：本地执行 `PBKDF2-HMAC-SHA256 (600,000 次迭代) + AES-256-GCM`，主密码永不离开设备；可选 Supabase 加密云同步（PostgreSQL RLS 行级隔离），也可纯离线使用。
- **双端自动填充 + 锁定态免密公钥保存 + 扩展精准辨识**：Android 系统级 Autofill 与 Chrome / Edge MV3 扩展双端支持 **ECDH P-256 锁定态公钥免密保存**、多网址 5 种防钓鱼策略与免打扰黑名单；扩展弹窗支持 **显式 `Enter` 动作标注**（填充 / 验证填充 / 复制密码，杜绝失败静默降级为复制）、**同站多账号辨识**（置顶、长用户名防截断、分类、自定义标签、匹配主机/端口/路径与附加网址来源）及快捷筛选。
- **四端敏感条目二次验证保护**：银行卡、服务器、主邮箱等高敏条目可单独开启二次验证；在 Web / App、浏览器扩展与 Android 原生自动填充（含指纹 / PIN 解锁态）均强制复核主密码。
- **效率键盘流与命令面板**：
  - Web / App 支持全局 **`Ctrl / Cmd + K` 快捷命令面板**与高级检索语法（`has:file`、`has:2fa`、`type:card|wifi|server|note`、`is:reprompt`、`is:overdue`、`http:`、`#标签`、`>` 命令模式）；
  - 扩展弹窗支持 `↑↓ / Enter / Alt+U/P/T` 全键盘操作流、**本地 6 位 PIN 快捷解锁**（5 次错输自毁）与 **30 秒敏感剪贴板倒计时比对清理**。
- **防回收登录打卡、内置 2FA 与健康体检（Watchtower）**：区分录入时间与「已确认登录日期」，提供 30 / 60 / 90 天自定打卡周期与 Android 跨时区离线提醒、内置 2FA 聚合验证器与 Google Authenticator 批量迁入、公网 HTTP 一键升 HTTPS、银行卡 60 天到期预警、重复条目智能合并、HIBP 匿名泄露核查、防追踪 Plus 邮箱别名与随机隐私用户名。
- **本机安全审计日志与零锁定双向无损迁移**：本机滚动留存 100 条安全事件（零明文密码记录）；支持拖拽无损导入 Bitwarden JSON / KeePass XML / 6 大平台 CSV，并支持随时导出加密备份（`.vault.json`）、**Bitwarden 标准 JSON（明文无损或独立口令加密封装）**、Bitwarden CSV、加密历史快照回滚与紧急救援卡。

---

## 浏览器扩展快捷键速查

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + Shift + L` | 一键填充当前网站匹配的账号与密码 |
| `Alt + Shift + G` | 在当前网页密码框直接生成并填入 16 位强密码（自动双框同填） |
| `Alt + Shift + X` | 全局一键急锁扩展保险箱并清空内存会话密钥 |
| `↑ / ↓`、`Enter`、`Alt + U / P / T` | 在扩展弹窗内全键盘切换条目、填充或复制账号 / 密码 / 2FA |

---

## 浏览器扩展安装指引

1. 下载最新 [CipherVault-chrome-edge-extension.zip](https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-chrome-edge-extension.zip) 并解压到本地固定文件夹；
2. 打开 `chrome://extensions` 或 `edge://extensions`，开启右上角 **「开发者模式」**；
3. 点击 **「加载已解压的扩展程序」**，选择刚刚解压的文件夹即可完成安装。

> 提示：可在 [Releases](https://github.com/dingzhibo/ciphervault/releases) 页面核对 `.apk.sha256` 与 `.zip.sha256` 文件校验下载完整性；Android 应用内更新也会在拉起安装前强制校验 APK SHA-256 摘要。

---

## 隐私政策、用户协议与反馈

- [隐私政策（中文）](https://dingzhibo.github.io/ciphervault/privacy.html) · [Privacy Policy (EN)](https://dingzhibo.github.io/ciphervault/privacy-en.html)
- [用户协议（中文）](https://dingzhibo.github.io/ciphervault/terms.html) · [Terms of Service (EN)](https://dingzhibo.github.io/ciphervault/terms-en.html)
- 问题反馈与安全报告：[GitHub Issues](https://github.com/dingzhibo/ciphervault/issues)

---

Copyright © 2026 dingzhibo. All Rights Reserved.
