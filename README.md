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

## 核心特性（v3.4）

- **纯离线动态二维码换机与轻量端到端加密附件**：
  - **离线动态分片二维码换机（`CVQR1`）**：零云端、零数据线、零明文！将当前 `AES-256-GCM` 密文二进制压缩切分为循环播放二维码，新设备在锁屏页或备份页摄像头连扫（或相册多图补扫），支持乱序接收与 SHA-256 整体强校验，重组后输入原主密码本地解密还原；
  - **轻量端到端加密附件**：支持为条目挂接 SSH `.pem` 私钥、恢复码截图、许可证等小文件（单文件 ≤ 128 KB、每条 ≤ 3 个、整库 ≤ 1.5 MB），超限图片在本地自动压缩，强制拦截 SVG/HTML 内联脚本预览风险，预览/复制/下载全程受敏感条目二次验证保护，并支持 `has:file` 秒搜与冲突合并差异对比。
- **零知识本地加密与三层防御**：本地执行 `PBKDF2-HMAC-SHA256 (600,000 次迭代) + AES-256-GCM`，主密码永不离开设备；可选 Supabase 加密云同步（PostgreSQL RLS 行级隔离 + 共同祖先三路冲突合并），也可纯离线使用。
- **双端自动填充 + 锁定态免密公钥保存**：Android 系统级 Autofill 与 Chrome / Edge MV3 扩展双端支持 **ECDH P-256 锁定态公钥免密保存**（不切 App、不输主密码、磁盘零明文，下次解锁自动合并同步），并覆盖多网址、5 种防钓鱼匹配策略与免打扰站点黑名单。
- **四端敏感条目二次验证保护**：银行卡、服务器、主邮箱等高敏条目可单独开启二次验证；在 Web / App、浏览器扩展与 Android 原生自动填充（含指纹 / PIN 解锁态）均强制复核主密码。
- **效率键盘流与命令面板**：
  - Web / App 支持全局 **`Ctrl / Cmd + K` 快捷命令面板**与高级检索语法（`has:file`、`has:2fa`、`type:card|wifi|server|note`、`is:reprompt`、`is:overdue`、`http:`、`#标签`、`>` 命令模式）；
  - 扩展弹窗支持 `↑↓ / Enter / Alt+U/P/T` 全键盘操作流、**本地 6 位 PIN 快捷解锁**（5 次错输自毁）与 **30 秒敏感剪贴板倒计时比对清理**。
- **防回收登录打卡、内置 2FA 与健康体检（Watchtower）**：30 / 60 / 90 天跨时区离线提醒、内置 2FA 聚合验证器与 Google Authenticator 批量迁入、公网 HTTP 一键升 HTTPS、银行卡 60 天到期预警、重复条目智能合并、HIBP k-Anonymity 匿名泄露核查、防追踪 Plus 邮箱别名与随机隐私用户名。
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
