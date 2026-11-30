import type { ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Icon, cx } from '../ds';
import { useMotionPrefs } from '../motion';
import { ease } from '../motion/tokens';
import { useHomeSummary } from '../hooks/useHomeSummary';
import '../styles/home.css';

type CardKind = 'plan' | 'notes' | 'review' | 'start';

/**
 * 四张卡片的图标均为 TAPIN UI.sketch 内嵌矢量（非通用图标库），
 * 坐标与色值按画板图层一比一换算。
 */
function PlanArt() {
  return (
    <svg viewBox="0 0 120 80" aria-hidden="true" focusable="false">
      <rect width="120" height="80" fill="#ffffff" />
      <rect x="11" y="11" width="20" height="20" fill="#e0e0e0" />
      <rect x="41" y="11" width="20" height="20" fill="#e0e0e0" />
      <rect x="71" y="11" width="20" height="20" fill="#e0e0e0" />
    </svg>
  );
}

function NotesArt() {
  return (
    <svg viewBox="0 0 72 90" aria-hidden="true" focusable="false">
      <rect x="2" y="0" width="60" height="80" fill="#e0e0e0" />
      <rect x="0" y="2" width="60" height="80" fill="#ffffff" />
      <rect x="54.2" y="40.9" width="5" height="50" fill="#e0e0e0" />
      <rect x="53.2" y="39.9" width="5" height="50" fill="#ffffff" />
    </svg>
  );
}

function ReviewArt() {
  return (
    <svg viewBox="0 0 72 72" aria-hidden="true" focusable="false">
      <polygon points="36,0 72,36 36,72 0,36" fill="#ffffff" />
      <rect x="35" y="5" width="4" height="35" fill="#e0e0e0" />
      <rect x="27.6" y="32.8" width="4" height="25" fill="#e0e0e0" />
    </svg>
  );
}

function StartArt() {
  return (
    <svg viewBox="0 0 105 94" aria-hidden="true" focusable="false">
      <rect x="0" y="4" width="50" height="90" fill="#ffffff" fillOpacity="0.9" />
      <rect x="55" y="0" width="50" height="90" fill="#ffffff" fillOpacity="0.9" />
      <rect x="45" y="4" width="15" height="90" fill="#f7f7f7" fillOpacity="0.9" />
    </svg>
  );
}

const CARDS: {
  kind: CardKind;
  title: string;
  to: string;
  Art: () => ReactElement;
}[] = [
  { kind: 'plan', title: '计划', to: '/plan', Art: PlanArt },
  { kind: 'notes', title: '笔记', to: '/notes', Art: NotesArt },
  { kind: 'review', title: '复习', to: '/review', Art: ReviewArt },
  { kind: 'start', title: 'Start!', to: '/study?mode=mixed', Art: StartArt },
];

export function HomePage() {
  const navigate = useNavigate();
  const { reduced, scale } = useMotionPrefs();
  const { summary } = useHomeSummary();
  const newProgress = summary.newGoal > 0 ? Math.min(100, (summary.newDone / summary.newGoal) * 100) : 100;
  const reviewProgress = summary.reviewGoal > 0 ? Math.min(100, (summary.reviewDone / summary.reviewGoal) * 100) : 100;

  return (
    <div className="home">
      <div className="home__stage">
        <motion.div
          className="home__hud"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42 * (scale || 1), ease: ease.emph }}
        >
          <div className="home__hud-main">
            <div className="home__stat">
              <span className="home__stat-label">今日新学</span>
              <span className="home__stat-value">
                {summary.newDone}
                <em>/{summary.newGoal}</em>
              </span>
              <span className="home__progress" aria-hidden="true">
                <span style={{ width: `${newProgress}%` }} />
              </span>
            </div>
            <div className="home__stat">
              <span className="home__stat-label">今日复习</span>
              <span className="home__stat-value">
                {summary.reviewDone}
                <em>/{summary.reviewGoal}</em>
              </span>
              <span className="home__progress" aria-hidden="true">
                <span style={{ width: `${reviewProgress}%` }} />
              </span>
            </div>
            <div className="home__chips">
              <span className="home__chip">连续 {summary.streak} 天</span>
              <span className="home__chip">正确率 {summary.accuracy}%</span>
              <span className="home__chip">待复习 {summary.dueCount}</span>
            </div>
          </div>
          <div className="home__hud-actions">
            <button type="button" className="home__quick" onClick={() => navigate('/study?mode=quick')}>
              <Icon name="play" size={15} strokeWidth={1.8} />
              快速学习
            </button>
            <button
              type="button"
              className="home__notice"
              onClick={() => navigate('/notifications')}
              aria-label={`通知${summary.unreadCount > 0 ? `，${summary.unreadCount} 条未读` : ''}`}
            >
              <Icon name="bell" size={18} strokeWidth={1.7} />
              {summary.unreadCount > 0 && <span className="home__notice-dot">{summary.unreadCount}</span>}
            </button>
          </div>
        </motion.div>

        <motion.div
          className="home__intro"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 * (scale || 1), ease: ease.emph }}
        >
          <h1 className="home__wordmark" aria-label="TAPIN">
            TAPIN
          </h1>
        </motion.div>

        <div className="home__band" aria-hidden="true" />

        <div className="home__cards">
          {CARDS.map((card, index) => {
            const isStart = card.kind === 'start';
            const { Art } = card;
            return (
              <motion.button
                key={card.kind}
                type="button"
                className={cx('home-card', `home-card--${card.kind}`)}
                onClick={() => navigate(card.to)}
                initial={{ opacity: 0, y: 22 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={reduced ? undefined : { scale: isStart ? 1.105 : 1.008 }}
                whileTap={reduced ? undefined : { scale: isStart ? 1.06 : 0.994 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.44, ease: ease.emph, delay: 0.1 + index * 0.06 }
                }
              >
                <span className="home-card__inner">
                  <span className="home-card__art">
                    <Art />
                  </span>
                  <span className="home-card__title">{card.title}</span>
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
