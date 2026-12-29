import{A as l,R as p}from"./appUpdate-zmVgJJaQ.js";import{t as i,g as c}from"./landingRoute-C8Vr-Pj2.js";import{ag as b}from"./main-Ds4GbIAz.js";import"./vendor-supabase-CTcyI1pr.js";import"./x-CNLHQXxW.js";function e(o){return o.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function r(o){const a=(o.generatedAtIso??new Date().toISOString()).slice(0,19).replace("T"," "),t=o.webUrl||"https://dingzhibo.github.io/ciphervault/",n=o.cloudUserEmail||i("本地离线模式（未绑定云账号）"),s=o.fingerprint||i("尚未生成"),d=c();return`<!doctype html>
<html lang="${e(d)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${e(i("CipherVault 紧急救援卡 (Emergency Kit)"))}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px;
      background: #f4f4f5;
      color: #18181b;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      line-height: 1.55;
    }
    .sheet {
      max-width: 720px;
      margin: 0 auto;
      background: #ffffff;
      border: 1.5px solid #d4d4d8;
      border-radius: 16px;
      padding: 28px 32px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.06);
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #10b981;
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    .brand { font-size: 22px; font-weight: 700; color: #09090b; margin: 0; }
    .subtitle { font-size: 12px; color: #52525b; margin: 4px 0 0; }
    .badge {
      font-size: 11px;
      font-weight: 600;
      color: #047857;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .warn {
      background: #fffbeb;
      border: 1px solid #fcd34d;
      color: #92400e;
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 12px;
      margin-bottom: 20px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .box {
      border: 1px solid #e4e4e7;
      border-radius: 10px;
      padding: 10px 14px;
      background: #fafafa;
    }
    .box-label { font-size: 11px; color: #71717a; margin-bottom: 4px; }
    .box-val {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      font-weight: 600;
      color: #18181b;
      word-break: break-all;
    }
    .handwrite {
      border: 1.5px dashed #10b981;
      border-radius: 12px;
      padding: 16px 18px;
      background: #f0fdf4;
      margin-bottom: 20px;
    }
    .handwrite h2 { margin: 0 0 12px; font-size: 14px; color: #065f46; }
    .line-row { margin-bottom: 14px; }
    .line-row:last-child { margin-bottom: 0; }
    .line-label { font-size: 12px; font-weight: 600; color: #27272a; margin-bottom: 6px; }
    .blank-line {
      height: 30px;
      border-bottom: 1.5px solid #52525b;
      background: rgba(255, 255, 255, 0.75);
      border-radius: 4px 4px 0 0;
    }
    .steps {
      border: 1px solid #e4e4e7;
      border-radius: 10px;
      padding: 14px 18px;
      font-size: 12px;
      color: #3f3f46;
    }
    .steps h3 { margin: 0 0 8px; font-size: 13px; color: #18181b; }
    .steps ol { margin: 0; padding-left: 18px; }
    .steps li { margin-bottom: 6px; }
    .footer {
      margin-top: 18px;
      font-size: 11px;
      color: #71717a;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { border: none; box-shadow: none; padding: 12px; }
    }
  </style>
</head>
<body>
  <main class="sheet">
    <div class="header">
      <div>
        <h1 class="brand">${e(i("CipherVault 紧急救援卡"))}</h1>
        <p class="subtitle">${e(i("Emergency Kit · 零知识加密保险箱离线恢复凭证"))}</p>
      </div>
      <span class="badge">v${e(l)} · AES-256-GCM</span>
    </div>

    <div class="warn">
      <strong>${e(i("安全提示："))}</strong>${e(i("CipherVault 采用端到端零知识加密，服务端与开发者均无法重置你的保险箱主密码。本卡片不包含任何明文密码，请打印后用笔亲手抄录主密码并妥善锁存（勿拍照存相册或发公共网盘）。"))}
    </div>

    <div class="grid">
      <div class="box">
        <div class="box-label">${e(i("云同步账号（Supabase）"))}</div>
        <div class="box-val">${e(n)}</div>
      </div>
      <div class="box">
        <div class="box-label">${e(i("密文指纹 / 当前活跃条目"))}</div>
        <div class="box-val">${e(s)} · ${e(i("{count} 条",{count:o.activeEntryCount}))}</div>
      </div>
      <div class="box">
        <div class="box-label">${e(i("网页版访问入口"))}</div>
        <div class="box-val">${e(t)}</div>
      </div>
      <div class="box">
        <div class="box-label">${e(i("Android 安装包官方发布页"))}</div>
        <div class="box-val">${e(p)}</div>
      </div>
    </div>

    <section class="handwrite">
      <h2>${e(i("手写抄录区（请打印后填写，切勿直接编辑保存在联网设备中）"))}</h2>
      <div class="line-row">
        <div class="line-label">${e(i("1. 保险箱主密码（Master Password，最高机密）"))}</div>
        <div class="blank-line"></div>
      </div>
      <div class="line-row">
        <div class="line-label">${e(i("2. 云同步账号登录密码（若使用云同步，可经邮箱重置）"))}</div>
        <div class="blank-line"></div>
      </div>
      <div class="line-row">
        <div class="line-label">${e(i("3. 离线 .vault.json 加密备份存放位置（如 U 盘 / 移动硬盘 / 私有网盘）"))}</div>
        <div class="blank-line"></div>
      </div>
    </section>

    <section class="steps">
      <h3>${e(i("紧急恢复步骤（换手机 / 电脑重装 / 断网场景）"))}</h3>
      <ol>
        <li>${e(i("打开上方网页版入口，或在 Releases 页面下载安装最新版 CipherVault Android APK。"))}</li>
        <li>${e(i("若使用云同步：登录上方云账号邮箱（若忘云登录密码可点「忘记云登录密码」邮件重置），随后输入手写的「保险箱主密码」解密全部数据。"))}</li>
        <li>${i("若完全离线恢复：在锁屏页点击「从密文备份恢复」，选择你的 <code>.vault.json</code> 文件并输入手写的「保险箱主密码」即可还原全部账号。")}</li>
      </ol>
    </section>

    <div class="footer">
      <span>${e(i("加密规范：PBKDF2-SHA256 (600,000 次) + AES-256-GCM"))}</span>
      <span>${e(i("生成时间：{time} UTC",{time:a}))}</span>
    </div>
  </main>
</body>
</html>
`}function x(o=new Date){const a=n=>String(n).padStart(2,"0");return`ciphervault-emergency-kit-${`${o.getFullYear()}${a(o.getMonth()+1)}${a(o.getDate())}`}.html`}async function h(o){const a=x(new Date),t=r(o);return b({filename:a,content:t,mimeType:"text/html;charset=utf-8",exportKind:"emergency_kit"})}function w(o){const a=r(o),t=window.open("","_blank","noopener,noreferrer,width=820,height=960");return t?(t.document.open(),t.document.write(a),t.document.close(),t.focus(),window.setTimeout(()=>{try{t.print()}catch{}},250),!0):!1}export{x as buildEmergencyKitFilename,r as buildEmergencyKitHtml,h as exportEmergencyKitFile,w as openPrintableEmergencyKit};
