import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/utils';
import { BookIcon, ChatIcon, StudyIcon } from '../components/icons';

function AuthFrame({ children, aside }: { children: React.ReactNode; aside?: boolean }) {
  return (
    <div className="auth-shell">
      {aside !== false ? (
        <div className="auth-brand">
          <div className="auth-logo">T</div>
          <h1 className="auth-slogan">把日语学进日常</h1>
          <p className="auth-desc">
            TAPIN 把辞书、间隔复习、AI 对话和学习社区放进同一个入口。每天十分钟，积累看得见。
          </p>
          <ul className="auth-points">
            <li>
              <BookIcon /> 200 词 N5–N4 核心辞书，随查随学
            </li>
            <li>
              <StudyIcon /> SM-2 间隔复习，按记忆曲线安排
            </li>
            <li>
              <ChatIcon /> AI 助手与学习房间，陪伴式练习
            </li>
          </ul>
          <div className="auth-note">数据经 Supabase 安全托管 · 支持访客体验</div>
        </div>
      ) : null}
      <div className="auth-panel">{children}</div>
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
      <div className="center-screen">
        <div className="spinner" aria-label="加载中" />
      </div>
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
      <div className="auth-card">
        <div className="auth-eyebrow">TAPIN · 日语学习</div>
        <h2 className="auth-title">登录或创建账号</h2>
        <p className="small muted">使用邮箱登录，或先以访客身份体验全部学习功能。</p>

        <div className="segmented" role="tablist" aria-label="登录方式">
          <button type="button" className={mode === 'password' ? 'on' : ''} onClick={() => setMode('password')}>
            密码登录
          </button>
          <button type="button" className={mode === 'magic' ? 'on' : ''} onClick={() => setMode('magic')}>
            邮件链接
          </button>
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>
            注册
          </button>
        </div>

        <form className="stack-sm" onSubmit={submit}>
          <label className="label">
            邮箱
            <input
              className="input"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {mode !== 'magic' ? (
            <label className="label">
              密码
              <input
                className="input"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder="至少 6 个字符"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
          ) : null}
          {error ? <div className="notice notice-error">{error}</div> : null}
          {message ? <div className="notice notice-success">{message}</div> : null}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? '处理中…' : mode === 'signup' ? '创建账号' : mode === 'magic' ? '发送登录链接' : '登录'}
          </button>
        </form>

        <div className="auth-divider">
          <span>或</span>
        </div>

        <button className="btn btn-block" type="button" onClick={guest} disabled={busy}>
          以访客身份继续
        </button>

        <div className="auth-links">
          <Link to="/auth/recovery">忘记密码？</Link>
          <span className="muted">访客数据仅保存在当前会话账号下</span>
        </div>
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
      <div className="auth-card center-text">
        <div className="auth-eyebrow">邮箱验证</div>
        <h2 className="auth-title">{errorText ? '链接已失效' : session ? '验证成功' : '正在验证…'}</h2>
        {errorText ? (
          <>
            <div className="notice notice-error">{decodeURIComponent(errorText)}</div>
            <Link className="btn btn-primary btn-block" to="/welcome">
              返回登录
            </Link>
          </>
        ) : (
          <>
            <div className="spinner" style={{ margin: '18px auto' }} aria-label="加载中" />
            <p className="small muted">{session ? '即将进入首页…' : loading ? '正在确认登录状态…' : '如未自动跳转，请点击下方按钮。'}</p>
            <Link className="btn btn-block" to={session ? '/home' : '/welcome'}>
              {session ? '进入首页' : '返回登录'}
            </Link>
          </>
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
      <div className="auth-card">
        <div className="auth-eyebrow">找回密码</div>
        <h2 className="auth-title">重置密码</h2>
        <p className="small muted">输入注册邮箱，我们会发送一条重置链接。</p>
        <form className="stack-sm" onSubmit={submit}>
          <label className="label">
            邮箱
            <input
              className="input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          {error ? <div className="notice notice-error">{error}</div> : null}
          {message ? <div className="notice notice-success">{message}</div> : null}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? '发送中…' : '发送重置链接'}
          </button>
        </form>
        <div className="auth-links">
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
      <div className="auth-card">
        <div className="auth-eyebrow">安全设置</div>
        <h2 className="auth-title">设置新密码</h2>
        {loading ? (
          <div className="spinner" style={{ margin: '18px auto' }} aria-label="加载中" />
        ) : !session ? (
          <>
            <div className="notice notice-warning">重置链接无效或已过期，请重新发起找回密码。</div>
            <Link className="btn btn-primary btn-block" to="/auth/recovery">
              重新发送重置链接
            </Link>
          </>
        ) : (
          <form className="stack-sm" onSubmit={submit}>
            <label className="label">
              新密码
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label className="label">
              确认新密码
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </label>
            {error ? <div className="notice notice-error">{error}</div> : null}
            {message ? <div className="notice notice-success">{message}</div> : null}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? '保存中…' : '保存新密码'}
            </button>
          </form>
        )}
      </div>
    </AuthFrame>
  );
}
