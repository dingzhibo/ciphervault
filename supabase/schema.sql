-- ============================================================================
-- CipherVault V2 (Supabase 零知识云同步) 上线 SQL
-- 涉及模块: CipherVault 前端 + Supabase PostgreSQL / Auth
-- 目标库: Supabase 默认数据库 (schema: public)
-- 执行顺序: 请在前端配置 .env.local 或上线前，在 Supabase SQL Editor 一键执行
-- 安全说明: 仅存储前端 AES-256-GCM 加密后的密文信封，启用 RLS 强隔离，支持幂等重入
-- ============================================================================

-- 1. 创建用户加密保险箱表（幂等）
CREATE TABLE IF NOT EXISTS public.user_vaults (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  envelope jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_vaults IS 'CipherVault 零知识加密保险箱表（仅存密文信封，无任何明文密码）';
COMMENT ON COLUMN public.user_vaults.user_id IS '关联 Supabase Auth 用户 ID';
COMMENT ON COLUMN public.user_vaults.envelope IS '前端 PBKDF2-SHA256 + AES-256-GCM 加密生成的密文信封 JSON';
COMMENT ON COLUMN public.user_vaults.revision IS '乐观锁递增版本号，防止多设备并发写入覆盖';

-- 2. 开启行级安全策略（RLS），强制每个登录用户只能访问自己的密文行
ALTER TABLE public.user_vaults ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_vaults_select_own" ON public.user_vaults;
CREATE POLICY "user_vaults_select_own"
  ON public.user_vaults
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_vaults_insert_own" ON public.user_vaults;
CREATE POLICY "user_vaults_insert_own"
  ON public.user_vaults
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_vaults_update_own" ON public.user_vaults;
CREATE POLICY "user_vaults_update_own"
  ON public.user_vaults
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_vaults_delete_own" ON public.user_vaults;
CREATE POLICY "user_vaults_delete_own"
  ON public.user_vaults
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 3. 收敛权限：禁止未登录匿名角色访问，仅授权已登录用户（受 RLS 约束）
REVOKE ALL ON TABLE public.user_vaults FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_vaults TO authenticated;

-- 4. 只读心跳函数（供 GitHub Actions 每 3 天轻量探活，避免 Supabase 免费版连续 7 天无访问自动休眠）
--    仅返回数据库当前时间，不访问任何业务表或用户密文数据
CREATE OR REPLACE FUNCTION public.keepalive_ping()
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.now();
$$;

COMMENT ON FUNCTION public.keepalive_ping() IS '只读数据库保活心跳函数，仅返回当前时间戳，不接触任何用户数据';

REVOKE ALL ON FUNCTION public.keepalive_ping() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.keepalive_ping() TO anon, authenticated;

-- ============================================================================
-- 回滚脚本（仅在需要彻底下线云同步表时手动执行，注意会清空云端密文）
-- ============================================================================
-- DROP FUNCTION IF EXISTS public.keepalive_ping();
-- DROP POLICY IF EXISTS "user_vaults_delete_own" ON public.user_vaults;
-- DROP POLICY IF EXISTS "user_vaults_update_own" ON public.user_vaults;
-- DROP POLICY IF EXISTS "user_vaults_insert_own" ON public.user_vaults;
-- DROP POLICY IF EXISTS "user_vaults_select_own" ON public.user_vaults;
-- DROP TABLE IF EXISTS public.user_vaults;
