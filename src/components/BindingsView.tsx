import { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Link2,
  Pencil,
  Search,
} from 'lucide-react'
import {
  BINDING_TYPES,
  BINDING_TYPE_MAP,
  CATEGORY_MAP,
  type BindingType,
  type VaultEntry,
} from '../types/vault'
import { aggregateBindings } from '../lib/vaultLifecycle'

interface BindingsViewProps {
  activeEntries: VaultEntry[]
  onEditEntry: (entry: VaultEntry) => void
  onCopyText: (value: string, label: string, isSecret?: boolean) => void
  onSwitchToCards: () => void
}

export function BindingsView({
  activeEntries,
  onEditEntry,
  onCopyText,
  onSwitchToCards,
}: BindingsViewProps) {
  const [selectedType, setSelectedType] = useState<'all' | BindingType>('all')
  const [query, setQuery] = useState('')
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set())

  const groups = useMemo(() => aggregateBindings(activeEntries), [activeEntries])

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase()
    return groups.filter((g) => {
      if (selectedType !== 'all' && g.type !== selectedType) return false
      if (!q) return true
      return (
        g.value.toLowerCase().includes(q) ||
        BINDING_TYPE_MAP[g.type].label.toLowerCase().includes(q) ||
        g.entries.some(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            e.username.toLowerCase().includes(q),
        )
      )
    })
  }, [groups, selectedType, query])

  const toggleGroup = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const unboundCount = useMemo(
    () => activeEntries.filter((e) => !e.bindings || e.bindings.length === 0).length,
    [activeEntries],
  )

  if (groups.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-14 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto">
          <Link2 className="w-6 h-6 text-emerald-400" />
        </div>
        <div className="max-w-md mx-auto space-y-1.5">
          <h2 className="text-base font-semibold text-zinc-100">还没有结构化绑定媒介</h2>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            编辑任意账号并添加「绑定手机 / 辅助邮箱 / 微信 / QQ」标签后，这里会自动帮你按手机号或邮箱反查全部关联平台——以后换手机号、注销邮箱再也不怕漏解绑！
          </p>
        </div>
        <button
          type="button"
          onClick={onSwitchToCards}
          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs transition cursor-pointer"
        >
          去账号卡片添加绑定标签
        </button>
      </section>
    )
  }

  return (
    <section className="space-y-4 pb-10">
      <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-400" />
            账号绑定关系反查图谱
          </h2>
          <p className="text-xs text-zinc-500">
            共追踪 <span className="font-mono text-emerald-400">{groups.length}</span> 个绑定媒介
            {unboundCount > 0 && ` · 另有 ${unboundCount} 个账号暂未添加结构化绑定标签`}
          </p>
        </div>
        <div className="relative sm:w-72">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜手机尾号、邮箱或平台名..."
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none"
          />
        </div>
      </div>

      {/* 按绑定媒介类型筛选 */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedType('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer shrink-0 ${
            selectedType === 'all'
              ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
              : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
          }`}
        >
          全部媒介 ({groups.length})
        </button>
        {BINDING_TYPES.map((bt) => {
          const count = groups.filter((g) => g.type === bt.id).length
          if (count === 0) return null
          return (
            <button
              key={bt.id}
              type="button"
              onClick={() => setSelectedType(bt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer shrink-0 ${
                selectedType === bt.id
                  ? 'bg-zinc-800 text-zinc-100 border-zinc-600'
                  : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
              }`}
            >
              {bt.label} ({count})
            </button>
          )
        })}
      </div>

      {/* 聚合反查卡片列表 */}
      {filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 py-10 text-center text-xs text-zinc-400">
          未找到匹配的绑定媒介
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroups.map((group) => {
            const meta = BINDING_TYPE_MAP[group.type]
            const isOpen = expandedKeys.has(group.key) || filteredGroups.length <= 3

            return (
              <div
                key={group.key}
                className="rounded-2xl bg-zinc-900/75 border border-zinc-800/90 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-800/40 transition cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] border shrink-0 ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="font-mono text-sm font-semibold text-zinc-100 truncate">
                      {group.value}
                    </span>
                  </div>

                  <span className="shrink-0 px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-emerald-300">
                    关联 {group.entries.length} 个账号
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-zinc-800/80 bg-zinc-950/50 divide-y divide-zinc-800/60">
                    {group.entries.map((entry) => {
                      const cat = CATEGORY_MAP[entry.category] ?? CATEGORY_MAP.other
                      return (
                        <div
                          key={entry.id}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-medium text-zinc-100 truncate">
                                {entry.title}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] border ${cat.badgeClass}`}
                              >
                                {cat.label}
                              </span>
                            </div>
                            <p className="text-xs font-mono text-zinc-500 truncate mt-0.5">
                              {entry.username}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onCopyText(entry.username, `${entry.title} 账号`)}
                              className="px-2 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                              title="复制账号"
                            >
                              <Copy className="w-3 h-3" />
                              账号
                            </button>
                            {entry.password && (
                              <button
                                type="button"
                                onClick={() =>
                                  onCopyText(entry.password, `${entry.title} 密码`, true)
                                }
                                className="px-2 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                                title="复制密码"
                              >
                                <Copy className="w-3 h-3" />
                                密码
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onEditEntry(entry)}
                              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                              title="编辑账号"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
