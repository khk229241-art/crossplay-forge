/**
 * McVersionNotesToggle — 버전 선택 영역 바로 아래의 「참고」 접이식 안내 버튼
 *
 * - 기본값은 접힘(false) — 화면을 단순하게 유지하고 필요한 사용자만 펼쳐 본다.
 * - 미지원(404) · 알파 전용 버전 목록은 `mcVersion.ts` 상수를 직접 import 해
 *   UI 와 판정 로직이 항상 같은 값을 쓰도록 한다(중복/불일치 없음).
 * - 터치 타겟 44px+ · aria-expanded/aria-controls · 펼침 시 `접기` 라벨.
 * - 기존 `자세한 설명 보기` 와 같은 DetailToggle/CollapsePanel 스타일을 재사용한다.
 */
import { useState } from 'react';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import {
  PAPER_ALPHA_ONLY_VERSIONS,
  PAPER_UNAVAILABLE_VERSIONS,
} from '../utils/mcVersion';

export interface McVersionNotesToggleProps {
  /** 토글 버튼·패널의 data-testid 접두사 (예: mc-version-notes-toggle) */
  testId: string;
  className?: string;
}

export function McVersionNotesToggle({ testId, className = '' }: McVersionNotesToggleProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className={`min-w-0 ${className}`}>
      <DetailToggle
        testId={testId}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        label="미지원·알파 버전·수동 교체 안내 보기"
        closeLabel="접기"
      />
      <CollapsePanel id={`${testId}-panel`} open={open}>
        <div className="mt-2 rounded-xl border border-hairline bg-slate-50/80 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-700">
          <ul data-testid={`${testId}-list`} className="space-y-2 break-words">
            <li data-testid={`${testId}-item-1`}>
              <strong className="font-semibold text-slate-900">
                ① PaperMC 공식 API 미제공(404) 버전
              </strong>{' '}
              — <code className="font-mono text-[10.5px]">{PAPER_UNAVAILABLE_VERSIONS.join(' · ')}</code>
              . 자동으로 받을 <code className="font-mono text-[10.5px]">paper.jar</code> 가 없어 엉뚱한{' '}
              <code className="font-mono text-[10.5px]">paper.jar</code> 를 받지 않도록 차단됩니다. 수동으로{' '}
              <code className="font-mono text-[10.5px]">server.jar</code> 를 교체하거나{' '}
              <strong className="font-semibold">NeoForge/Forge/Fabric + ViaProxy</strong> 로 구성하세요.
            </li>
            <li data-testid={`${testId}-item-2`}>
              <strong className="font-semibold text-slate-900">② PaperMC 알파(ALPHA) 전용 버전</strong> —{' '}
              <code className="font-mono text-[10.5px]">{PAPER_ALPHA_ONLY_VERSIONS.join(' · ')}</code>. 안정
              (STABLE) 빌드가 없어 기본 드롭다운에서 제외됩니다. 직접 입력하면 원인 안내가 표시되며, 수동{' '}
              <code className="font-mono text-[10.5px]">server.jar</code> 교체 또는 모드 로더(NeoForge/Forge/Fabric)
              + ViaProxy 로 이용하세요.
            </li>
            <li data-testid={`${testId}-item-3`}>
              <strong className="font-semibold text-slate-900">③ 버전별 Java 자동 분기</strong> —{' '}
              <code className="font-mono text-[10.5px]">26.x · 1.20.5+</code> = Java 21 ·{' '}
              <code className="font-mono text-[10.5px]">1.18~1.20.4</code> = Java 17 ·{' '}
              <code className="font-mono text-[10.5px]">1.17</code> = Java 16 ·{' '}
              <code className="font-mono text-[10.5px]">1.12~1.16.5</code> = Java 11 (구형 모드팩은 Java 8 권장) ·{' '}
              <code className="font-mono text-[10.5px]">1.8~1.11 · 1.7.10</code> = Java 8.
            </li>
            <li data-testid={`${testId}-item-4`}>
              <strong className="font-semibold text-slate-900">④ 모바일(베드락) 접속 &amp; ViaProxy</strong> —{' '}
              1.21.1 등 26.3 미만 모드 서버는{' '}
              <code className="font-mono text-[10.5px]">ViaProxy + Geyser-ViaProxy</code> 로 자동 연결되고,
              1.16.5 이하 구버전은 Geyser 단독 직결이 제한됩니다.
            </li>
            <li data-testid={`${testId}-item-5`}>
              <strong className="font-semibold text-slate-900">⑤ 실행·접속 확인 범위 참고</strong> — Windows 실기기에서의{' '}
              <code className="font-mono text-[10.5px]">.bat</code>/
              <code className="font-mono text-[10.5px]">.ps1</code> 실행과 실제 인게임{' '}
              <code className="font-mono text-[10.5px]">1.21.1</code> 접속은 환경상 아직 확인하지 못한
              상태입니다. 문제가 생기면 오류 로그를 보내 주시면 바로 진단해 드릴 수 있습니다.
            </li>
          </ul>
        </div>
      </CollapsePanel>
    </div>
  );
}

export default McVersionNotesToggle;
