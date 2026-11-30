import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, type Variants } from 'framer-motion';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/utils';
import { Button, cx, Field, Icon, Input, Logo, Notice, Segmented, Spinner } from '../ds';
import { useMotionPrefs } from '../motion';
import { du, ease, spring, stagger } from '../motion/tokens';
import '../styles/auth.css';

type AuthMode = 'password' | 'magic' | 'signup';

const LINK_ERROR_TEXT: Record<string, string> = {
  access_denied: '登录链接已失效或已被使用，请重新发送登录链接。',
  otp_expired: '登录链接已过期，请重新发送登录链接。',
};

function readableLinkError(raw: string): string {
  const fallback = LINK_ERROR_TEXT[raw];
  if (fallback) return fallback;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/* ------------------------------------------------------------------ */
/* 页面骨架                                                             */
/* ------------------------------------------------------------------ */

function Brand() {
  const { reduced } = useMotionPrefs();
  const group: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduced ? 0 : stagger.base, delayChildren: reduced ? 0 : 0.06 } },
  };
  const rise: Variants = {
    hidden: { opacity: 0, y: reduced ? 0 : 14 },
    show: { opacity: 1, y: 0, transition: reduced ? { duration: 0 } : { duration: du.component, ease: ease.out } },
  };
  const pop: Variants = {
    hidden: { opacity: 0, scale: reduced ? 1 : 0.82, rotate: reduced ? 0 : -4 },
    show: { opacity: 1, scale: 1, rotate: 0, transition: reduced ? { duration: 0 } : spring.elastic },
  };

  return (
    <motion.aside className="auth__brand" variants={group} aria-label="TAPIN 品牌">
      <motion.div className="auth__brand-top" variants={rise}>
        <span className="auth__mark">
          <Logo size={160} />
        </span>
        <div className="auth__brand-copy">
          <p className="auth__kicker">TAPIN STUDY LEDGER · 日语学习</p>
          <h1 className="auth__wordmark">TAPIN</h1>
          <p className="auth__lede">把辞书、间隔复习、AI 对话和学习社区放进同一个入口。每天十分钟，积累看得见。</p>
        </div>
      </motion.div>

      <motion.ul className="auth__features" variants={rise}>
        <li className="auth__feature">
          <span className="auth__feature-icon">
            <Icon name="book" size={15} />
          </span>
          <span className="auth__feature-text">N5–N4 核心辞书，随查随学</span>
          <span className="auth__feature-tag">200 词</span>
        </li>
        <li className="auth__feature">
          <span className="auth__feature-icon">
            <Icon name="refresh" size={15} />
          </span>
          <span className="auth__feature-text">SM-2 间隔复习，按记忆曲线安排</span>
          <span className="auth__feature-tag">自动排期</span>
        </li>
        <li className="auth__feature">
          <span className="auth__feature-icon">
            <Icon name="sparkle" size={15} />
          </span>
          <span className="auth__feature-text">AI 助手与学习房间，陪伴式练习</span>
          <span className="auth__feature-tag">全天候</span>
        </li>
      </motion.ul>

      <motion.p className="auth__meta" variants={rise}>
        数据经 Supabase 安全托管 · 支持访客体验
      </motion.p>

      <div className="auth__geo" aria-hidden="true">
        <motion.span className="auth__geo-block auth__geo-block--yellow" variants={pop} />
        <motion.span className="auth__geo-block auth__geo-block--cyan" variants={pop} />
        <motion.span className="auth__geo-block auth__geo-block--outline" variants={pop} />
        <motion.span className="auth__geo-block auth__geo-block--bar" variants={pop} />
      </div>
    </motion.aside>
  );
}

function AuthFrame({ children, aside = true }: { children: ReactNode; aside?: boolean }) {
  const { reduced } = useMotionPrefs();
  const frame: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduced ? 0 : stagger.base, delayChildren: reduced ? 0 : 0.04 } },
  };
  const rise: Variants = {
    hidden: { opacity: 0, y: reduced ? 0 : 14 },
    show: { opacity: 1, y: 0, transition: reduced ? { duration: 0 } : { duration: du.component, ease: ease.out } },
  };

  return (
    <div className="auth">
      <div className="auth__edge" aria-hidden="true" />
      <div className="auth__ribbon" aria-hidden="true" />
      <motion.div
        className={cx('auth__inner', !aside && 'auth__inner--single')}
        variants={frame}
        initial="hidden"
        animate="show"
      >
        {aside ? (
          <Brand />
        ) : (
          <motion.div className="auth__solehead" variants={rise}>
            <span className="auth__solemark">
              <Logo size={34} />
            </span>
            <span className="auth__soleword">TAPIN</span>
            <span className="auth__solelabel">日语学习账本</span>
          </motion.div>
        )}
        <div className="auth__panel">{children}</div>
      </motion.div>
    </div>
  );
}

function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const { reduced } = useMotionPrefs();
  const rise: Variants = {
    hidden: { opacity: 0, y: reduced ? 0 : 12 },
    show: { opacity: 1, y: 0, transition: reduced ? { duration: 0 } : { duration: du.component, ease: ease.out } },
  };
  return (
    <motion.div className={className} variants={rise}>
      {children}
    </motion.div>
  );
}

function AuthCard({ children }: { children: ReactNode }) {
  const { reduced } = useMotionPrefs();
  const card: Variants = {
    hidden: { opacity: 0, y: reduced ? 0 : 18 },
    show: {
      opacity: 1,
      y: 0,
      transition: reduced
        ? { duration: 0 }
        : {
            duration: du.page,
            ease: ease.emph,
            staggerChildren: stagger.base,
            delayChildren: 0.04,
          },
    },
  };
  return (
    <motion.div className="auth__card" variants={card} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

function CardHead({ eyebrow, title, sub, center }: { eyebrow: string; title: string; sub: string; center?: boolean }) {
  return (
    <header className={cx('auth__head', center && 'auth__head--center')}>
      <p className="auth__eyebrow">
        <span className="auth__tick" aria-hidden="true" />
        {eyebrow}
      </p>
      <h2 className="auth__title">{title}</h2>
      <p className="auth__sub">{sub}</p>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* 欢迎页                                                               */
/* ------------------------------------------------------------------ */

export function WelcomePage() {
  const { session, loading, signInWithPassword, signInWithEmail, signUpWithPassword, signInAsGuest } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (loading) {
    return (
      <AuthFrame aside={false}>
        <AuthCard>
          <Reveal>
            <div className="auth__loading">
              <Spinner />
              <div>
                <p className="auth__loading-title">正在确认登录状态</p>
                <p className="auth__muted">请稍候，正在读取你的学习账本…</p>
              </div>
            </div>
          </Reveal>
        </AuthCard>
      </AuthFrame>
    );
  }
  if (session) return <Navigate to="/home" replace />;

  function switchMode(next: AuthMode) {
    setMode(next);
    setError('');
    setMessage('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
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

  const signingUp = mode === 'signup';
  const head =
    mode === 'signup'
      ? { eyebrow: 'CREATE ACCOUNT', title: '创建 TAPIN 账号', sub: '设置邮箱与密码，注册后即可同步辞书、笔记与复习进度。' }
      : mode === 'magic'
        ? { eyebrow: 'WELCOME BACK', title: '邮件链接登录', sub: '无需记忆密码，我们会把一次性登录链接发送到你的邮箱。' }
        : { eyebrow: 'WELCOME BACK', title: '登录 TAPIN', sub: '输入邮箱与密码，继续今天的学习账本。' };

  return (
    <AuthFrame>
      <AuthCard>
        <Reveal>
          <CardHead eyebrow={head.eyebrow} title={head.title} sub={head.sub} />
        </Reveal>

        <Reveal>
          {signingUp ? (
            <div className="auth__switchbar">
              <span>正在注册新的学习账号</span>
              <button type="button" className="auth__textbtn" onClick={() => switchMode('password')}>
                返回登录
              </button>
            </div>
          ) : (
            <Segmented
              value={mode}
              options={[
                { value: 'password', label: '密码登录' },
                { value: 'magic', label: '邮件链接' },
              ]}
              onChange={(next) => switchMode(next)}
              ariaLabel="登录方式"
              className="auth__seg"
            />
          )}
        </Reveal>

        <Reveal>
          <form className="auth__form" onSubmit={submit}>
            <div className="auth__fields">
              <Field label="邮箱" htmlFor="auth-email" hint={mode === 'magic' ? '登录链接会发送到这个邮箱' : undefined}>
                <Input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              {mode !== 'magic' ? (
                <Field
                  label="密码"
                  htmlFor="auth-password"
                  hint="至少 6 个字符"
                >
                  <Input
                    id="auth-password"
                    type="password"
                    autoComplete={signingUp ? 'new-password' : 'current-password'}
                    placeholder="至少 6 个字符"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
              ) : null}
              {error ? <Notice tone="wrong">{error}</Notice> : null}
              {message ? <Notice tone="correct">{message}</Notice> : null}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                block
                loading={busy}
                iconRight="arrow-right"
              >
                {busy ? '处理中…' : mode === 'signup' ? '创建账号' : mode === 'magic' ? '发送登录链接' : '登录'}
              </Button>
            </div>
          </form>
        </Reveal>

        <Reveal>
          <div className="auth__divider">
            <span>或</span>
          </div>
        </Reveal>

        <Reveal>
          <Button type="button" variant="ghost" block icon="user" loading={busy} onClick={guest}>
            以访客身份体验
          </Button>
        </Reveal>

        <Reveal>
          <div className="auth__foot">
            <div className="auth__links">
              <Link className="auth__link" to="/auth/recovery">
                忘记密码？
              </Link>
              {signingUp ? (
                <button type="button" className="auth__textbtn" onClick={() => switchMode('password')}>
                  已有账号？返回登录
                </button>
              ) : (
                <button type="button" className="auth__textbtn" onClick={() => switchMode('signup')}>
                  注册新账号
                </button>
              )}
            </div>
            <p className="auth__hint">访客数据仅保存在当前会话账号下。</p>
          </div>
        </Reveal>
      </AuthCard>
    </AuthFrame>
  );
}

/* ------------------------------------------------------------------ */
/* 邮件链接回调                                                         */
/* ------------------------------------------------------------------ */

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
    const timer = window.setTimeout(() => navigate('/home', { replace: true }), 700);
    return () => window.clearTimeout(timer);
  }, [session, navigate]);

  const verified = Boolean(session);

  return (
    <AuthFrame aside={false}>
      <AuthCard>
        <Reveal>
          <CardHead
            eyebrow="MAGIC LINK"
            title={errorText ? '链接未通过验证' : verified ? '验证成功' : '正在验证登录链接'}
            sub={
              errorText
                ? '这次登录没有完成，你可以返回登录页重新获取链接。'
                : verified
                  ? '邮箱验证完成，即将进入首页…'
                  : loading
                    ? '正在确认登录状态…'
                    : '正在读取链接中的登录信息，请稍候。'
            }
            center
          />
        </Reveal>

        <Reveal>
          <div className="auth__statusline">
            <span
              className={cx(
                'auth__statusdot',
                errorText ? 'is-error' : verified ? 'is-ok' : 'is-waiting',
              )}
              aria-hidden="true"
            />
            <span>{errorText ? '验证失败' : verified ? '已通过验证' : loading ? '确认中' : '等待确认'}</span>
          </div>
        </Reveal>

        {errorText ? (
          <>
            <Reveal>
              <Notice tone="wrong" title="验证信息">
                {readableLinkError(errorText)}
              </Notice>
            </Reveal>
            <Reveal>
              <div className="auth__actions">
                <Button variant="primary" size="lg" block onClick={() => navigate('/welcome')}>
                  返回登录
                </Button>
                <Button variant="ghost" block onClick={() => navigate('/auth/recovery')}>
                  找回密码
                </Button>
              </div>
            </Reveal>
          </>
        ) : (
          <Reveal>
            <div className="auth__statusbox">
              <Spinner />
              <p className="auth__muted">
                {verified ? '即将进入首页，如未自动跳转请点击下方按钮。' : '如未自动跳转，请点击下方按钮继续。'}
              </p>
              <Button
                variant={verified ? 'primary' : 'ghost'}
                size="lg"
                block
                onClick={() => navigate(verified ? '/home' : '/welcome', { replace: true })}
              >
                {verified ? '进入首页' : '返回登录'}
              </Button>
            </div>
          </Reveal>
        )}
      </AuthCard>
    </AuthFrame>
  );
}

/* ------------------------------------------------------------------ */
/* 找回密码                                                             */
/* ------------------------------------------------------------------ */

export function AuthRecoveryPage() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    const target = email.trim();
    if (!target) {
      setError('请输入邮箱地址');
      return;
    }
    setBusy(true);
    try {
      await resetPassword(target);
      setMessage('重置链接已发送，请查收邮箱并点击链接设置新密码');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame aside={false}>
      <AuthCard>
        <Reveal>
          <CardHead
            eyebrow="PASSWORD RECOVERY"
            title="找回密码"
            sub="输入注册邮箱，我们会发送一条重置链接，点击后即可设置新密码。"
          />
        </Reveal>

        <Reveal>
          <form className="auth__form" onSubmit={submit}>
            <div className="auth__fields">
              <Field label="邮箱" htmlFor="recovery-email" hint="重置链接会发送到这个邮箱">
                <Input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </Field>
              {error ? <Notice tone="wrong">{error}</Notice> : null}
              {message ? <Notice tone="correct">{message}</Notice> : null}
              <Button type="submit" variant="primary" size="lg" block loading={busy} iconRight="send">
                {busy ? '发送中…' : '发送重置链接'}
              </Button>
            </div>
          </form>
        </Reveal>

        <Reveal>
          <div className="auth__foot">
            <div className="auth__links">
              <Link className="auth__link" to="/welcome">
                返回登录
              </Link>
              <span className="auth__hint">邮件可能延迟 1–2 分钟，请同时检查垃圾邮件箱。</span>
            </div>
          </div>
        </Reveal>
      </AuthCard>
    </AuthFrame>
  );
}

/* ------------------------------------------------------------------ */
/* 重置密码                                                             */
/* ------------------------------------------------------------------ */

export function AuthResetPage() {
  const { session, loading, updatePassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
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
      window.setTimeout(() => navigate('/home', { replace: true }), 800);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame aside={false}>
      <AuthCard>
        <Reveal>
          <CardHead
            eyebrow="NEW PASSWORD"
            title="设置新密码"
            sub="为当前账号设置新的登录密码，完成后将自动进入首页。"
          />
        </Reveal>

        {loading ? (
          <Reveal>
            <div className="auth__loading">
              <Spinner />
              <div>
                <p className="auth__loading-title">正在确认重置链接</p>
                <p className="auth__muted">请稍候…</p>
              </div>
            </div>
          </Reveal>
        ) : !session ? (
          <>
            <Reveal>
              <Notice tone="warning" title="链接不可用">
                重置链接无效或已过期，请重新发起找回密码。
              </Notice>
            </Reveal>
            <Reveal>
              <div className="auth__actions">
                <Button variant="primary" size="lg" block onClick={() => navigate('/auth/recovery')}>
                  重新发送重置链接
                </Button>
                <Button variant="ghost" block onClick={() => navigate('/welcome')}>
                  返回登录
                </Button>
              </div>
            </Reveal>
          </>
        ) : (
          <Reveal>
            <form className="auth__form" onSubmit={submit}>
              <div className="auth__fields">
                <Field label="新密码" htmlFor="reset-password" hint="至少 6 个字符">
                  <Input
                    id="reset-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="至少 6 个字符"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
                <Field label="确认新密码" htmlFor="reset-confirm">
                  <Input
                    id="reset-confirm"
                    type="password"
                    autoComplete="new-password"
                    placeholder="再次输入新密码"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                  />
                </Field>
                {error ? <Notice tone="wrong">{error}</Notice> : null}
                {message ? <Notice tone="correct">{message}</Notice> : null}
                <Button type="submit" variant="primary" size="lg" block loading={busy} iconRight="check">
                  {busy ? '更新中…' : '更新密码'}
                </Button>
              </div>
            </form>
          </Reveal>
        )}
      </AuthCard>
    </AuthFrame>
  );
}
