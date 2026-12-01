/* 路由表现层元数据测试（B0）：导航五项、方向映射与最长前缀匹配。 */

import { describe, expect, it } from 'vitest';
import {
  NAV_ITEMS,
  directionForPath,
  routeMetaFor,
} from './routes';

describe('NAV_ITEMS', () => {
  it('固定五项导航且学习项居中强调', () => {
    expect(NAV_ITEMS.map((item) => item.route)).toEqual([
      '/home',
      '/dictionary',
      '/study',
      '/ai',
      '/profile',
    ]);
    expect(NAV_ITEMS[2]).toMatchObject({ id: 'study', emphasis: true });
  });

  it('统计归入「我的」二级页，AI/CHAT 占据导航第四项', () => {
    expect(NAV_ITEMS[3]).toMatchObject({ id: 'ai', label: 'AI/CHAT', route: '/ai' });
    expect(NAV_ITEMS.some((item) => (item.route as string) === '/stats')).toBe(false);
    expect(routeMetaFor('/stats')).toMatchObject({
      direction: 'forward',
      nav: false,
      navTab: 'profile'
    });
    expect(routeMetaFor('/ai')).toMatchObject({
      title: 'AI/CHAT',
      direction: 'tab',
      nav: false
    });
  });
});

describe('directionForPath', () => {
  it('浏览器后退一律为 back', () => {
    expect(directionForPath('/dictionary', 'POP')).toBe('back');
  });

  it('按路由登记返回方向', () => {
    expect(directionForPath('/status', 'PUSH')).toBe('swap');
    expect(directionForPath('/study', 'PUSH')).toBe('up');
    expect(directionForPath('/review', 'PUSH')).toBe('up');
    expect(directionForPath('/ai', 'PUSH')).toBe('tab');
  });

  it('未登记路由回退 forward', () => {
    expect(directionForPath('/does-not-exist', 'PUSH')).toBe('forward');
  });
});

describe('routeMetaFor', () => {
  it('动态子路径归属词表路由，父路径仍归属词书', () => {
    expect(routeMetaFor('/dictionary/jlpt-n5').path).toBe('/dictionary/:dictId');
    expect(routeMetaFor('/dictionary')).toMatchObject({ path: '/dictionary', nav: true });
    expect(routeMetaFor('/word/w-1001')).toMatchObject({ path: '/word/:wordId', nav: false });
    expect(routeMetaFor('/hidden').path).toBe('/hidden');
    expect(routeMetaFor('/custom').path).toBe('/custom');
  });

  it('骨架与导航显隐符合页面决议', () => {
    expect(routeMetaFor('/study')).toMatchObject({ skeleton: 'S2', nav: false });
    expect(routeMetaFor('/home')).toMatchObject({ skeleton: 'S1', nav: true });
  });
});
