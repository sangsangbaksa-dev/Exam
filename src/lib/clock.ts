/**
 * 앱 전체가 쓰는 시계. 주소에 ?speed=N 을 붙이면 N배속으로 흐른다(테스트·시연용).
 */
const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const speed = Math.max(1, Math.min(600, Number(params.get('speed')) || 1));
const origin = Date.now();

export const clockSpeed = speed;

export function now() {
  if (speed === 1) return Date.now();
  return origin + (Date.now() - origin) * speed;
}
