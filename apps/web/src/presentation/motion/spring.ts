/* rAF 弹簧积分器（半隐式欧拉）。
 * 参数为「占位值」，精确的刚度/阻尼/质量将在后续「动效指导计划」中给定；
 * 当前实现保证结构正确、可工作、且支持中途改目标时继承速度（不归零重启）。
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
}

export interface SpringState {
  value: number;
  velocity: number;
  target: number;
  config: SpringConfig;
}

/* 进入（聚焦）：欠阻尼 → 减速后轻微过冲回弹 */
export const SPRING_ENTER: SpringConfig = { stiffness: 210, damping: 20, mass: 1 };
/* 移出（恢复）：临界阻尼附近 → 平滑回位、无过冲 */
export const SPRING_LEAVE: SpringConfig = { stiffness: 170, damping: 26, mass: 1 };

export function createSpring(value: number, config: SpringConfig): SpringState {
  return { value, velocity: 0, target: value, config };
}

export function springStep(s: SpringState, dt: number): void {
  const force = -s.config.stiffness * (s.value - s.target);
  const damp = -s.config.damping * s.velocity;
  const accel = (force + damp) / s.config.mass;
  s.velocity += accel * dt;
  s.value += s.velocity * dt;
}

export function springSettled(s: SpringState, precision = 0.001): boolean {
  return Math.abs(s.velocity) < precision && Math.abs(s.value - s.target) < precision;
}
