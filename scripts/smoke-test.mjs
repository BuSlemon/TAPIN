import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const results = [];
const ok = (name, detail = '') => results.push(`PASS ${name}${detail ? ' · ' + detail : ''}`);
const fail = (name, err) => {
  results.push(`FAIL ${name} · ${err?.message ?? err}`);
};

function check(name, condition, detail) {
  if (condition) ok(name, detail);
  else fail(name, detail ?? '断言失败');
}

try {
  const { data: auth, error: authErr } = await sb.auth.signInAnonymously();
  if (authErr) throw authErr;
  check('匿名登录', Boolean(auth.session?.access_token), `uid=${auth.user.id.slice(0, 8)}…`);

  const uid = auth.user.id;

  const { data: profile, error: pErr } = await sb.from('profiles').select('*').eq('id', uid).maybeSingle();
  check('注册触发器创建档案', !pErr && profile?.id === uid, profile?.display_name);

  const { data: prefs } = await sb.from('notification_preferences').select('*').eq('user_id', uid).maybeSingle();
  check('注册触发器创建通知偏好', Boolean(prefs), prefs?.timezone);

  const { data: plan, error: planErr } = await sb
    .from('study_plans')
    .insert({ user_id: uid, name: '冒烟计划', daily_new: 5 })
    .select()
    .single();
  check('创建学习计划', !planErr && plan?.id, planErr?.message);

  const { error: dayErr } = await sb.from('study_plan_days').insert({ plan_id: plan.id, weekday: 1 });
  check('创建学习日', !dayErr, dayErr?.message);

  const { data: item, error: itemErr } = await sb
    .from('review_items')
    .insert({
      user_id: uid,
      entry_key: 'ja-0001',
      entry: { term: '私', reading: 'わたし', meaning: '我' },
      direction: 'jp2zh',
      state: 'review',
      due_at: new Date().toISOString(),
    })
    .select()
    .single();
  check('创建复习项', !itemErr && item?.id, itemErr?.message);

  const { data: session, error: sErr } = await sb
    .from('study_sessions')
    .insert({ user_id: uid, plan_id: plan.id, mode: 'review' })
    .select()
    .single();
  check('创建学习会话', !sErr && session?.id, sErr?.message);

  const { error: aErr } = await sb.from('study_answers').insert({
    session_id: session.id,
    user_id: uid,
    review_item_id: item.id,
    entry_key: 'ja-0001',
    mode: 'review',
    grade: 3,
    correct: true,
    elapsed_ms: 1200,
  });
  check('追加学习答案', !aErr, aErr?.message);

  const { data: finished, error: fErr } = await sb.rpc('finish_study_session', {
    p_session_id: session.id,
    p_duration_ms: 4200,
  });
  check('完成会话并写统计', !fErr && finished?.status === 'completed', fErr?.message);

  const { data: stats } = await sb.from('daily_stats').select('*').eq('user_id', uid);
  check('每日统计可读', (stats?.length ?? 0) === 1, `streak=${stats?.[0]?.streak}`);

  const { data: note, error: nErr } = await sb
    .from('notes')
    .insert({ user_id: uid, entry_key: 'ja-0001', title: '私のノート', body_text: 'わたし = 我' })
    .select()
    .single();
  check('创建笔记', !nErr && note?.id, nErr?.message);

  const { data: changes, error: cErr } = await sb.rpc('sync_pull', { p_since: 0, p_limit: 100 });
  check('同步增量拉取', !cErr && (changes?.length ?? 0) >= 2, `changes=${changes?.length}`);

  const { data: room, error: rErr } = await sb.rpc('create_room', {
    p_name: '冒烟房间',
    p_topic: '测试',
    p_visibility: 'public',
  });
  check('创建聊天室', !rErr && room?.member_count === 1, rErr?.message);

  const { data: msg, error: mErr } = await sb.rpc('send_room_message', {
    p_room_id: room.id,
    p_body: { text: 'こんにちは' },
  });
  check('发送房间消息', !mErr && msg?.seq > 0, mErr?.message);

  const { data: rooms } = await sb.from('rooms').select('id,name,member_count').eq('id', room.id);
  check('房间列表可读', rooms?.length === 1);

  const { data: readSeq, error: rrErr } = await sb.rpc('mark_room_read', { p_room_id: room.id });
  check('标记房间已读', !rrErr && Number(readSeq) >= Number(msg.seq), rrErr?.message);

  // 越权检查：未登录客户端不应读到任何数据
  const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: anonProfiles, error: anonErr } = await anon.from('profiles').select('id');
  check('匿名未登录读不到数据', Boolean(anonErr) || (anonProfiles?.length ?? 0) === 0, anonErr?.code);

  const { error: delErr } = await sb.rpc('delete_my_account');
  check('注销账号', !delErr, delErr?.message);
} catch (e) {
  fail('未捕获异常', e);
}

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} 通过`);
process.exit(failed ? 1 : 0);
