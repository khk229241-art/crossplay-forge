import { useEffect, useRef } from 'react';

/**
 * 상단에 차오르는 스크롤 진행 바 (v12.1에서 4종 HTML에 추가한 것과 같은 동작)
 * - 스크롤 위치 비율(0~100%)을 requestAnimationFrame으로 묶어 가볍게 갱신합니다.
 * - 스크롤할 내용이 없는 짧은 화면에서는 width 0% / opacity 0으로 조용히 숨습니다.
 */
export function ScrollProgressBar() {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    let ticking = false;
    const updateScrollProgress = () => {
      ticking = false;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.width = `${(ratio * 100).toFixed(2)}%`;
      bar.style.opacity = ratio > 0 ? '1' : '0';
    };
    const requestUpdate = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateScrollProgress);
    };

    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate, { passive: true });
    window.addEventListener('load', requestUpdate);
    updateScrollProgress();

    return () => {
      window.removeEventListener('scroll', requestUpdate);
      window.removeEventListener('resize', requestUpdate);
      window.removeEventListener('load', requestUpdate);
    };
  }, []);

  return (
    <div
      ref={barRef}
      id="scrollProgressBar"
      className="scroll-progress-bar"
      aria-hidden="true"
      data-testid="scroll-progress-bar"
    />
  );
}
