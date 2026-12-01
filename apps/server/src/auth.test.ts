import test from 'node:test';
import assert from 'node:assert/strict';
import { signToken, verifyToken } from './auth.ts';

const user = { id: 'u-test', displayName: '测试学习者', localId: 'local-test-123' };

test('token 可签发并校验', () => {
  const token = signToken(user);
  const decoded = verifyToken(token);
  assert.equal(decoded?.id, user.id);
  assert.equal(decoded?.displayName, user.displayName);
});

test('篡改后的 token 校验失败', () => {
  const token = signToken(user);
  const [payload, signature] = token.split('.');
  const tampered = `${payload.slice(0, -2)}xx.${signature}`;
  assert.equal(verifyToken(tampered), null);
  assert.equal(verifyToken(`${payload}.${signature.slice(0, -2)}yy`), null);
  assert.equal(verifyToken('not-a-token'), null);
});
