# CipherVault — 零知识加密密码保险箱（支持 Supabase 多端云同步）

深色暗黑极客风的密码保险箱，专为个人管理 Google、QQ、GitHub 等长期不登易忘/易回收账号打造。支持 **纯本地离线模式** 与 **Supabase 免费云端密文同步模式**，0 元部署到 GitHub Pages 即可在手机和电脑间无缝使用。

## 双层零知识安全架构

1. **访问隔离（Supabase Auth + PostgreSQL RLS）**：每个登录账号只能读写 `auth.uid() = user_id` 对应的自己那一行记录，匿名访问已被彻底拒绝。
2. **内容端到端加密（Web Crypto API）**：所有账号密码在浏览器本地通过 `PBKDF2-HMAC-SHA256`（600,000 次迭代 + 随机盐）派生密钥，并使用 `AES-256-GCM` 认证加密成密文信封后再上传 Supabase。**保险箱主密码永不离开浏览器，连数据库后台都只能看到乱码密文。**
3. **多端防覆盖（乐观锁 `revision`）**：电脑与手机同时修改时自动检测版本号冲突，弹出冲突处理横幅，绝不静默丢数据。

## 核心功能

- **防遗忘 / 防回收登录打卡**：为每个账号设置登录提醒周期（如 QQ 60 天、Google 90 天），超期自动标红预警，登录完一键「已登录打卡」刷新周期。
- **关联绑定线索记录**：记录绑定手机尾号、辅助邮箱、2FA 验证方式，解决久不登录忘关联信息的痛点。
- **V1 旧数据一键迁移上云**：首次登录 Supabase 云账号若检测到本机已有本地保险箱，支持一键校验主密码直接上传云端。
- **离线双保险（`.vault.json`）**：随时导出/导入强加密备份文件，防止浏览器清缓存或云端免费项目休眠带来焦虑。
- **自动锁屏 & 剪贴板保护**：闲置自动清空内存并锁屏，复制密码后停留前台 30 秒自动尝试清空剪贴板。

---

## 本地运行与测试

```bash
npm install
npm test       # 运行加解密、防回收提醒、密码生成与云同步乐观锁单测
npm run dev    # 本地开发预览 (http://localhost:5173)
npm run build  # 生产构建输出至 dist/
```

---

## 3 分钟免费开通 Supabase 云同步

### 第 1 步：创建免费 Supabase 项目
1. 打开 [https://supabase.com](https://supabase.com) 使用 GitHub 账号直接免费登录；
2. 点击 **New project**，填写项目名（如 `ciphervault`）、设置数据库密码、区域选 **Singapore** 或 **Tokyo**（国内访问较快），点击创建等待约 1~2 分钟。

### 第 2 步：一键建表并开启 RLS 行级权限隔离
1. 进入刚建好的项目 → 左侧菜单点击 **SQL Editor** → 点击 **New query**；
2. 打开本项目里的 [`supabase/schema.sql`](./supabase/schema.sql)，全选复制并粘贴到 SQL Editor 中，点击 **Run** 执行（脚本完全幂等，出现 `Success` 即建表与安全策略生效）。

> **小贴士（跳过测试期收验证邮件卡顿）**：  
> 如果希望注册邮箱后直接能登录（不等验证邮件），进入左侧 **Authentication → Providers → Email**，把 **Confirm email** 关闭并保存即可。

### 第 3 步：填入本地环境变量（本地联调）
1. 进入 Supabase 左侧 **Project Settings → API**（或 **Data API / API Keys**），复制两项值：
   - **Project URL**（形如 `https://xxxx.supabase.co`）
   - **anon / publishable public key**（⚠️ 仅复制公开 key，**绝对不要复制 `service_role` / secret key**）
2. 在本项目根目录将 `.env.example` 复制一份命名为 `.env.local`，填入上面两个值：
   ```env
   VITE_SUPABASE_URL=https://你的项目ID.supabase.co
   VITE_SUPABASE_ANON_KEY=你的anon_public_key
   ```
3. 重启 `npm run dev`，打开 `http://localhost:5173` 就能看到顶部的 **「登录 / 注册」Supabase 云同步入口**！

---

## 0 元部署到 GitHub Pages（含云同步上线）

1. 在 GitHub 新建仓库并将本项目推送到 `main` 分支（`.env.local` 和 `*.vault.json` 已在 `.gitignore` 中排除，绝不会被推送）。
2. 进入 GitHub 仓库的 **Settings → Secrets and variables → Actions → New repository secret**，添加两条 Secret：
   - `VITE_SUPABASE_URL`：你的 Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY`：你的 Supabase anon public key
3. 进入 **Settings → Pages**，将 **Source** 改为 **GitHub Actions**，等待 1 分钟自动构建上线，即可获得永久免费 HTTPS 网址，手机与电脑同时登录即可全端加密同步！

> **Supabase 免费版温馨提示**：如果连续 7 天没有任何数据库读写，免费项目会自动暂停休眠（数据安全保留，去后台点一下 Restore 即可恢复）。仓库已内置 [`.github/workflows/keepalive-supabase.yml`](./.github/workflows/keepalive-supabase.yml) 每 3 天调用一次只读 `public.keepalive_ping()` 心跳函数自动保活（需先在 Supabase SQL Editor 执行最新 [`supabase/schema.sql`](./supabase/schema.sql)）；同时仍建议偶尔使用右上角 **「导出备份」** 保留一份离线 `.vault.json` 双保险。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。

