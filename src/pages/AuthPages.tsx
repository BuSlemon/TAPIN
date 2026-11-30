import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/utils';
import {
  Button,
  ButtonLink,
  Field,
  Icon,
  Notice,
  Segmented,
  Spinner,
  Stack,
  TextInput,
} from '../ui';

function AuthFrame({ children, aside = true }: { children: React.ReactNode; aside?: boolean }) {
  return (
    <div className={`tp-auth${aside ? '' : ' tp-auth--single'}`}>
      {aside ? (
        <div className="tp-auth__brand">
          <div className="tp-auth__logo">
            <span className="tp-auth__logo-mark">T</span>
            <span>TAPIN</span>
          </div>
          <div className="tp-auth__statement">
            <div className="tp-auth__kicker">TAPIN STUDY LEDGER · 日语学习</div>
            <h1 className="tp-auth__title">
              把日语
              <br />
              学进<em>日常</em>
            </h1>
            <p className="tp-auth__sub">
              TAPIN 把辞书、间隔复习、AI 对话和学习社区放进同一个入口。每天十分钟，积累看得见。
            </p>
          </div>
          <div className="tp-auth__features">
            <div className="tp-auth__feature">
              <Icon name="book" size={16} />
              <span>N5–N4 核心辞书，随查随学</span>
              <span>200 词</span>
            </div>
            <div className="tp-auth__feature">
              <Icon name="layers" size={16} />
              <span>SM-2 间隔复习，按记忆曲线安排</span>
              <span>自动排期</span>
            </div>
            <div className="tp-auth__feature">
              <Icon name="sparkles" size={16} />
              <span>AI 助手与学习房间，陪伴式练习</span>
              <span>全天候</span>
            </div>
          </div>
          <div className="tp-auth__meta">
            <span>数据经 Supabase 安全托管</span>
            <span>支持访客体验</span>
          </div>
        </div>
      ) : null}
      <div className="tp-auth__panel">{children}</div>
    </div>
  );
}

export function WelcomePage() {
  const { session, loading, signInWithPassword, signInWithEmail, signUpWithPassword, signInAsGuest } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'password' | 'magic' | 'signup'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (loading) {
    return (
      <AuthFrame aside={false}>
        <div className="tp-auth__card" style={{ display: 'grid', placeItems: 'center', minHeight: 220 }}>
          <Spinner label="正在确认登录状态" />
        </div>
      </AuthFrame>
    );
  }
  if (session) return <Navigate to="/home" replace />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    if (!email.trim()) {
      setError('请输入邮箱地址');
      return;
    }
    if (mode !== 'magic' && password.length < 6) {
      setError('密码至少需要 6 个字符');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'password') {
        await signInWithPassword(email.trim(), password);
        navigate('/home', { replace: true });
      } else if (mode === 'signup') {
        const immediate = await signUpWithPassword(email.trim(), password);
        if (immediate) {
          navigate('/home', { replace: true });
        } else {
          setMessage('注册成功，请前往邮箱点击验证链接完成注册');
        }
      } else {
        await signInWithEmail(email.trim());
        setMessage('登录链接已发送，请查收邮箱（含垃圾邮件箱）');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function guest() {
    setBusy(true);
    setError('');
    try {
      await signInAsGuest();
      navigate('/home', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <div className="tp-auth__card">
        <div className="tp-auth__head">
          <h2>登录或创建账号</h2>
          <p>使用邮箱登录，或先以访客身份体验全部学习功能。</p>
        </div>
        <Stack gap="md">
          <Segmented
            label="登录方式"
            value={mode}
            onChange={(value) => setMode(value as 'password' | 'magic' | 'signup')}
            options={[
              { value: 'password', label: '密码登录' },
              { value: 'magic', label: '邮件链接' },
              { value: 'signup', label: '注册' },
            ]}
          />
          <form onSubmit={submit}>
            <Stack gap="md">
              <Field label="邮箱" htmlFor="auth-email">
                <TextInput
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              {mode !== 'magic' ? (
                <Field label="密码" htmlFor="auth-password" hint="至少 6 个字符">
                  <TextInput
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder="至少 6 个字符"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
              ) : null}
              {error ? <Notice tone="error">{error}</Notice> : null}
              {message ? <Notice tone="success">{message}</Notice> : null}
              <Button type="submit" variant="primary" size="lg" block disabled={busy}>
                {busy ? '处理中…' : mode === 'signup' ? '创建账号' : mode === 'magic' ? '发送登录链接' : '登录'}
              </Button>
            </Stack>
          </form>
          <div className="tp-auth__divider">或</div>
          <Button type="button" variant="outline" block onClick={guest} disabled={busy}>
            以访客身份继续
          </Button>
          <div className="tp-auth__foot">
            <Stack gap="xs">
              <span>
                <Link to="/auth/recovery">忘记密码？</Link>
              </span>
              <span>访客数据仅保存在当前会话账号下。</span>
            </Stack>
          </div>
        </Stack>
      </div>
    </AuthFrame>
  );
}

export function AuthLinkPage() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const errorText = useMemo(() => {
    const hash = window.location.hash.replace(/^#/, '');
    const fromHash = new URLSearchParams(hash).get('error_description');
    return fromHash ?? params.get('error_description') ?? params.get('error') ?? '';
  }, [params]);

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => navigate('/home', { replace: true }), 700);
    return () => clearTimeout(timer);
  }, [session, navigate]);

  return (
    <AuthFrame aside={false}>
      <div className="tp-auth__card" style={{ textAlign: 'center' }}>
        <div className="tp-auth__head">
          <h2>{errorText ? '链接已失效' : session ? '验证成功' : '正在验证…'}</h2>
          <p>邮箱验证</p>
        </div>
        {errorText ? (
          <Stack gap="md">
            <Notice tone="error">{decodeURIComponent(errorText)}</Notice>
            <ButtonLink to="/welcome" variant="primary" block>
              返回登录
            </ButtonLink>
          </Stack>
        ) : (
          <Stack gap="md">
            <div>
              <Spinner label="加载中" />
            </div>
            <p className="tp-small tp-muted">
              {session ? '即将进入首页…' : loading ? '正在确认登录状态…' : '如未自动跳转，请点击下方按钮。'}
            </p>
            <ButtonLink to={session ? '/home' : '/welcome'} variant="outline" block>
              {session ? '进入首页' : '返回登录'}
            </ButtonLink>
          </Stack>
        )}
      </div>
    </AuthFrame>
  );
}

export function AuthRecoveryPage() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await resetPassword(email.trim());
      setMessage('重置链接已发送，请查收邮箱并点击链接设置新密码');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame aside={false}>
      <div className="tp-auth__card">
        <div className="tp-auth__head">
          <h2>重置密码</h2>
          <p>输入注册邮箱，我们会发送一条重置链接。</p>
        </div>
        <form onSubmit={submit}>
          <Stack gap="md">
            <Field label="邮箱" htmlFor="recovery-email">
              <TextInput
                id="recovery-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
            {message ? <Notice tone="success">{message}</Notice> : null}
            <Button type="submit" variant="primary" block disabled={busy}>
              {busy ? '发送中…' : '发送重置链接'}
            </Button>
          </Stack>
        </form>
        <div className="tp-auth__foot">
          <Link to="/welcome">返回登录</Link>
        </div>
      </div>
    </AuthFrame>
  );
}

export function AuthResetPage() {
  const { session, loading, updatePassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('密码至少需要 6 个字符');
      return;
    }
    if (password !== confirm) {
      setError('两次输入的密码不一致');
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      setMessage('密码已更新，正在进入首页…');
      setTimeout(() => navigate('/home', { replace: true }), 800);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame aside={false}>
      <div className="tp-auth__card">
        <div className="tp-auth__head">
          <h2>设置新密码</h2>
          <p>安全设置</p>
        </div>
        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', minHeight: 120 }}>
            <Spinner label="加载中" />
          </div>
        ) : !session ? (
          <Stack gap="md">
            <Notice tone="warning">重置链接无效或已过期，请重新发起找回密码。</Notice>
            <ButtonLink to="/auth/recovery" variant="primary" block>
              重新发送重置链接
            </ButtonLink>
          </Stack>
        ) : (
          <form onSubmit={submit}>
            <Stack gap="md">
              <Field label="新密码" htmlFor="reset-password" hint="至少 6 个字符">
                <TextInput
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="至少 6 个字符"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <Field label="确认新密码" htmlFor="reset-confirm">
                <TextInput
                  id="reset-confirm"
                  type="password"
                  autoComplete="new-password"
                  placeholder="再次输入新密码"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </Field>
              {error ? <Notice tone="error">{error}</Notice> : null}
              {message ? <Notice tone="success">{message}</Notice> : null}
              <Button type="submit" variant="primary" block disabled={busy}>
                {busy ? '更新中…' : '更新密码'}
              </Button>
            </Stack>
          </form>
        )}
      </div>
    </AuthFrame>
  );
}
