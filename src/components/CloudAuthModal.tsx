import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Cloud, Lock, Mail, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface CloudAuthModalProps {
  onClose: () => void
  onAuthSuccess: (email: string) => void
}

type AuthTab = 'signin' | 'signup'

export function CloudAuthModal({ onClose, onAuthSuccess }: CloudAuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)

    if (!supabase) {
      setError('当前尚未配置 Supabase 环境变量（VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY）')
      return
    }

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('请输入有效的邮箱地址')
      return
    }
    if (password.length < 6) {
      setError('云账号登录密码至少需要 6 位')
      return
    }

    if (tab === 'signup' && password !== confirmPassword) {
      setError('两次输入的登录密码不一致')
      return
    }

    setBusy(true)
    try {
      if (tab === 'signin') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        })
        if (signInError) {
          throw new Error(
            signInError.message.includes('Invalid login credentials')
              ? '邮箱或登录密码错误（若是刚注册账号，请先检查邮箱验证链接）'
              : signInError.message,
          )
        }
        onAuthSuccess(data.user?.email ?? trimmedEmail)
        onClose()
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        })
        if (signUpError) {
          throw new Error(signUpError.message)
        }
        if (data.session) {
          onAuthSuccess(data.user?.email ?? trimmedEmail)
          onClose()
        } else {
          setNotice(
            '注册成功！请前往邮箱点击验证链接后再回来登录（若测试环境想跳过邮件确认，可在 Supabase 后台 Authentication → Providers → Email 中关闭 Confirm email）。',
          )
          setTab('signin')
          setConfirmPassword('')
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '认证请求失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/70">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-zinc-100">Supabase 云端加密同步</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 rounded-xl bg-zinc-950 border border-zinc-800 p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                setTab('signin')
                setError(null)
              }}
              className={`py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                tab === 'signin'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              登录已有云账号
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup')
                setError(null)
                setNotice(null)
              }}
              className={`py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                tab === 'signup'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              注册新云账号
            </button>
          </div>

          <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 text-[11px] leading-relaxed text-emerald-200/85">
            <strong className="text-emerald-300">双层安全隔离：</strong>
            此处的「云账号登录密码」仅用于验证你的同步身份；你的账号清单依然只由本地「保险箱主密码」在浏览器加密，云端数据库永远只存密文。
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">邮箱地址</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 pl-9 pr-3 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">云账号登录密码</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位（建议与保险箱主密码区分）"
                  autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 pl-9 pr-3 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none"
                />
              </div>
            </div>

            {tab === 'signup' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-300">确认登录密码</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再次输入登录密码"
                  autoComplete="new-password"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 px-3 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans outline-none"
                />
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 text-xs text-rose-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2.5 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <span>{notice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-semibold text-sm transition cursor-pointer"
            >
              {busy ? '连接 Supabase 中...' : tab === 'signin' ? '登录并连接云端保险箱' : '注册云账号'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
