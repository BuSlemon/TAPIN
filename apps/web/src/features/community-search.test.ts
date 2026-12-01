/* 社区搜索测试：覆盖字词、空格容错、错位、拼音、假名与罗马音。 */

import { describe, expect, it } from 'vitest';
import type { CommunityPost } from '../infrastructure/local/community';
import {
  searchCommunityPosts,
  splitCommunityHighlight
} from './community-search';

function post(body: string, overrides: Partial<CommunityPost> = {}): CommunityPost {
  return {
    id: `post-${body}`,
    author: '学习者',
    official: false,
    mine: true,
    topic: 'share',
    body,
    createdAt: 1,
    liked: false,
    likes: 0,
    comments: [],
    ...overrides
  };
}

function matches(posts: CommunityPost[], query: string): string[] {
  return searchCommunityPosts(posts, query).map((hit) => hit.post.body);
}

describe('searchCommunityPosts', () => {
  it('空查询返回全部帖子', () => {
    const posts = [post('第一条'), post('第二条')];
    expect(matches(posts, '   ')).toHaveLength(2);
  });

  it('命中单个字与完整词语', () => {
    const posts = [post('今天学习日语'), post('去公园散步')];
    expect(matches(posts, '习')).toEqual(['今天学习日语']);
    expect(matches(posts, '学习日语')).toEqual(['今天学习日语']);
  });

  it('忽略空格与标点差异', () => {
    const posts = [post('学习，打卡'), post('无关内容')];
    expect(matches(posts, '学习 打卡')).toEqual(['学习，打卡']);
  });

  it('支持隔字错位（字符按顺序但不连续）', () => {
    const posts = [post('今天学习了一会儿，然后去打卡'), post('今天只打了卡')];
    expect(matches(posts, '学习打卡')).toEqual(['今天学习了一会儿，然后去打卡']);
  });

  it('支持乱序错位', () => {
    const posts = [post('学习打卡'), post('今天休息')];
    expect(matches(posts, '打卡学习')).toEqual(['学习打卡']);
  });

  it('支持拼音与带空格的拼音', () => {
    const posts = [post('我喜欢学习日语'), post('今天下雨')];
    expect(matches(posts, 'xuexi')).toEqual(['我喜欢学习日语']);
    expect(matches(posts, 'xue xi')).toEqual(['我喜欢学习日语']);
  });

  it('支持拼音首字母', () => {
    const posts = [post('学习打卡'), post('今天休息')];
    expect(matches(posts, 'xxdk')).toEqual(['学习打卡']);
  });

  it('支持片假名、平假名互搜', () => {
    const posts = [post('TAPIN タピン 社区'), post('无关内容')];
    expect(matches(posts, 'たぴん')).toEqual(['TAPIN タピン 社区']);
    expect(matches(posts, 'タピン')).toEqual(['TAPIN タピン 社区']);
  });

  it('支持罗马音检索假名（含长音写法）', () => {
    const posts = [post('タピンで日本語を勉強する'), post('とうきょうの街')];
    expect(matches(posts, 'tapin')).toEqual(['タピンで日本語を勉強する']);
    expect(matches(posts, 'tokyo')).toEqual(['とうきょうの街']);
    expect(matches(posts, 'toukyou')).toEqual(['とうきょうの街']);
  });

  it('支持搜索话题名', () => {
    const posts = [post('普通分享', { topic: 'checkin' })];
    expect(matches(posts, '打卡')).toEqual(['普通分享']);
  });
});

describe('splitCommunityHighlight', () => {
  it('将直配片段标记为高亮', () => {
    const parts = splitCommunityHighlight('今天学习 打卡', '学习打卡');
    expect(parts.filter((part) => part.hit).map((part) => part.text)).toEqual([
      '学习 打卡'
    ]);
  });

  it('拼音等间接匹配不高亮原文', () => {
    expect(splitCommunityHighlight('学习打卡', 'xuexi')).toEqual([
      { text: '学习打卡', hit: false }
    ]);
  });
});
