/**
 * P-09 结算页（B1）。
 * 结算数据按会话 ID 从本地学习记录读取；不携带自算评级，不做二次调度。
 */

import { useNavigate, useParams } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import { PageShell } from '../components/shell/AppShell';
import { Button, EmptyState } from '../components/ui/primitives';
import { PageState } from '../components/PageState';
import { ResultPanel } from '../components/session/ResultPanel';
import { useAsync } from '../hooks/useAsync';

export function ResultPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { services } = useServices();

  const { state, reload } = useAsync(async () => {
    if (!id) throw new Error('缺少会话标识');
    return unwrap(await services.review.session(id));
  });

  return (
    <PageShell skeleton="S2" motion="none">
      <PageState state={state} onRetry={reload} loadingText="正在读取结算…">
        {(session) =>
          session.settlement ? (
            <ResultPanel
              session={session}
              settlement={session.settlement}
              onAgain={() => navigate('/study', { state: { autoStart: true } })}
              onWrongReview={() => navigate('/review', { state: { mode: 'wrong' } })}
              onExtra={() => navigate(`/extra/${session.settlement?.id ?? ''}`)}
              onExit={() => navigate(session.kind === 'review' ? '/review' : '/home')}
            />
          ) : (
            <EmptyState
              title="这次会话还没有结算"
              hint="完成本组作答后，结算会由学习引擎生成。"
              action={
                <Button variant="primary" onClick={() => navigate('/study')}>
                  返回学习
                </Button>
              }
            />
          )
        }
      </PageState>
    </PageShell>
  );
}
