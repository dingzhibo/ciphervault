# CipherVault

**端到端零知识加密密码保险箱（Web / PWA · Android · Chrome / Edge 扩展）**

> 本仓库仅用于托管 CipherVault **官方编译客户端、浏览器扩展安装包、版本校验摘要（SHA-256）及问题反馈**，不包含源代码。

---

## 官方下载与入口

| 平台 | 下载 / 访问方式 |
| :--- | :--- |
| **Web / PWA 网页版** | https://dingzhibo.github.io/ciphervault/ |
| **Android 原生客户端（APK）** | [直接下载最新版 CipherVault-android.apk](https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-android.apk) |
| **Chrome / Edge 浏览器扩展（ZIP）** | [直接下载最新版 CipherVault-chrome-edge-extension.zip](https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-chrome-edge-extension.zip) |
| **全部历史发布与 SHA-256 摘要** | https://github.com/dingzhibo/ciphervault/releases |

---

## 核心特性

- **零知识本地加密**：本地采用 `PBKDF2-HMAC-SHA256 (600,000 次迭代) + AES-256-GCM`，主密码永不离开你的设备，云端仅存储端到端乱码密文。
- **全端自动填充**：支持 Android 系统级 Autofill（硬件指纹 / 6 位 PIN 秒解 + 自动复制 2FA）与 Chrome / Edge MV3 扩展（域名防钓鱼匹配、锁定态公钥免密保存、解锁查看自动合并）。
- **防回收登录打卡与内置 2FA**：30/60/90 天防遗忘离线提醒、内置 2FA 动态验证器、Google Authenticator 二维码批量迁入与 6 大密码器 CSV 导入。
- **数据完全自主**：零广告、零追踪，支持随时导出加密备份（`.vault.json`）、打印紧急救援卡或导出标准 Bitwarden CSV。

---

## 浏览器扩展安装指引

1. 下载最新 [CipherVault-chrome-edge-extension.zip](https://github.com/dingzhibo/ciphervault/releases/latest/download/CipherVault-chrome-edge-extension.zip) 并解压到本地固定文件夹；
2. 打开 `chrome://extensions` 或 `edge://extensions`，开启右上角 **「开发者模式」**；
3. 点击 **「加载已解压的扩展程序」**，选择刚刚解压的文件夹即可完成安装。

## 隐私政策、用户协议与反馈

- [隐私政策（中文）](https://dingzhibo.github.io/ciphervault/privacy.html) · [Privacy Policy (EN)](https://dingzhibo.github.io/ciphervault/privacy-en.html)
- [用户协议（中文）](https://dingzhibo.github.io/ciphervault/terms.html) · [Terms of Service (EN)](https://dingzhibo.github.io/ciphervault/terms-en.html)
- 问题反馈与安全报告：[GitHub Issues](https://github.com/dingzhibo/ciphervault/issues)

---

Copyright © 2026 dingzhibo. All Rights Reserved.
