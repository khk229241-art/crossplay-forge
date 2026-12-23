/**
 * 서버 엔진 선택 · RAM 프로필 — 단일 공유 상태 소스 (single shared source of truth)
 *
 * - `서버 빌더`의 `NeoForgeVelocityCard` 와 `모드+플러그인` 전용 탭(`DualServerTab`)이
 *   같은 상태를 구독하므로, 한쪽에서 엔진을 바꾸면 다른 쪽에 즉시 반영됩니다(중복 state 없음).
 * - 기본 엔진은 `velocity`(Velocity 2서버 = mods + plugins 둘 다 사용) — 사용자 요청
 *   "기본은 2같다 쓸 수 있게 하는 걸로".
 * - 엔진 · RAM 프로필 선택은 UI 상태만 바꾸며 `ServerConfig` · ZIP 생성 · EULA 가드는 바꾸지 않습니다.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type ServerEngineChoice = 'paper' | 'neoforge' | 'velocity';

/** PC 의 tools/hardware_autotune.py 프로필과 같은 식별자 (auto = PC 가 RAM/CPU 를 자동 감지) */
export type RamProfileChoice = 'auto' | 'low' | 'balanced_gaming' | 'dedicated_16g' | 'high';

export const DEFAULT_ENGINE_CHOICE: ServerEngineChoice = 'velocity';
export const DEFAULT_RAM_PROFILE: RamProfileChoice = 'auto';

export interface EngineChoiceState {
  engine: ServerEngineChoice;
  setEngine: (next: ServerEngineChoice) => void;
  ramProfile: RamProfileChoice;
  setRamProfile: (next: RamProfileChoice) => void;
}

const EngineChoiceContext = createContext<EngineChoiceState | null>(null);

export function EngineChoiceProvider({
  children,
  initialEngine = DEFAULT_ENGINE_CHOICE,
  initialRamProfile = DEFAULT_RAM_PROFILE,
}: {
  children: ReactNode;
  initialEngine?: ServerEngineChoice;
  initialRamProfile?: RamProfileChoice;
}) {
  const [engine, setEngine] = useState<ServerEngineChoice>(initialEngine);
  const [ramProfile, setRamProfile] = useState<RamProfileChoice>(initialRamProfile);
  const value = useMemo<EngineChoiceState>(
    () => ({ engine, setEngine, ramProfile, setRamProfile }),
    [engine, ramProfile]
  );
  return <EngineChoiceContext.Provider value={value}>{children}</EngineChoiceContext.Provider>;
}

export function useEngineChoice(): EngineChoiceState {
  const ctx = useContext(EngineChoiceContext);
  if (!ctx) {
    throw new Error('useEngineChoice must be used within EngineChoiceProvider');
  }
  return ctx;
}
