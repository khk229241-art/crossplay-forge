/**
 * commandBlockAssistant.ts 단위 테스트 (Node + tsx, 외부 테스트 프레임워크 없음)
 * 실행: node --import tsx tests/commandBlockAssistant.test.ts
 */
import assert from 'node:assert/strict';
import {
  COMMAND_BLOCK_ENABLED_KEY,
  DEFAULT_COMMAND_BLOCK_ENABLED,
  EFFECTS,
  AI_COMMAND_SYSTEM_PROMPT,
  analyzeCommandSafety,
  buildAiCommandMessages,
  buildGoogleSearchUrl,
  extractCommandsFromText,
  loadCommandBlockEnabled,
  maskSecret,
  naturalLanguageToCommands,
  parseDurationFrom,
  parseLevelFrom,
  parseRomanNumeral,
  requestAiCommandDraft,
  saveCommandBlockEnabled,
  type AiCommandConfig,
} from '../src/utils/commandBlockAssistant';

let pass = 0;
let fail = 0;
const failures: Array<{ name: string; msg: string }> = [];

function test(name: string, fn: () => void | Promise<void>): void {
  try {
    const r = fn();
    if (r && typeof (r as Promise<void>).then === 'function') {
      throw new Error('async test must use "await" via runAsync');
    }
    pass += 1;
    console.log(`  [PASS] ${name}`);
  } catch (e) {
    fail += 1;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push({ name, msg });
    console.log(`  [FAIL] ${name} — ${msg}`);
  }
}

async function testAsync(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    pass += 1;
    console.log(`  [PASS] ${name}`);
  } catch (e) {
    fail += 1;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push({ name, msg });
    console.log(`  [FAIL] ${name} — ${msg}`);
  }
}

function cmds(text: string): string[] {
  return naturalLanguageToCommands(text).commands;
}

function first(text: string): string {
  const c = cmds(text);
  assert.ok(c.length > 0, `no command for "${text}"`);
  return c[0];
}

async function main(): Promise<void> {
  console.log('== 1. 상태 효과 (레벨/로마숫자/시간/무한/파티클/대상) ==');

  test('EFFECTS 25종 이상 등록(39종)', () => {
    assert.ok(EFFECTS.length >= 25, `effects=${EFFECTS.length}`);
    assert.equal(EFFECTS.length, 39);
  });

  test('신속 2 30초 → amplifier = level-1 (1)', () => {
    assert.equal(first('신속 2 30초'), 'effect give @a minecraft:speed 30 1');
  });

  test('신속 II 30초 → 로마숫자 II = 레벨 2 → amplifier 1', () => {
    assert.equal(first('신속 II 30초'), 'effect give @a minecraft:speed 30 1');
  });

  test('신속 3 1분 → 60초 · amplifier 2', () => {
    assert.equal(first('신속 3 1분'), 'effect give @a minecraft:speed 60 2');
  });

  test('신속 2 1시간 → 3600초', () => {
    assert.equal(first('신속 2 1시간'), 'effect give @a minecraft:speed 3600 1');
  });

  test('야간 투시 무한 → infinite · amplifier 0', () => {
    assert.equal(first('야간 투시 무한'), 'effect give @a minecraft:night_vision infinite 0');
  });

  test('신속 2 30초 파티클 숨김 → 마지막 인자 true', () => {
    assert.equal(first('신속 2 30초 파티클 숨김'), 'effect give @a minecraft:speed 30 1 true');
  });

  test('신속 1 30초 → amplifier 0', () => {
    assert.equal(first('신속 1 30초'), 'effect give @a minecraft:speed 30 0');
  });

  test('신속 레벨 2 30초 → amplifier 1', () => {
    assert.equal(first('신속 레벨 2 30초'), 'effect give @a minecraft:speed 30 1');
  });

  test('신속 2레벨 30초 → amplifier 1', () => {
    assert.equal(first('신속 2레벨 30초'), 'effect give @a minecraft:speed 30 1');
  });

  test('신속 (옵션 없음) → 기본 30초 · amplifier 0', () => {
    assert.equal(first('신속'), 'effect give @a minecraft:speed 30 0');
  });

  test('회복·재생 → 두 효과(즉시 회복 + 재생) 2개 명령어', () => {
    const c = cmds('회복·재생');
    assert.equal(c.length, 2);
    assert.equal(c[0], 'effect give @a minecraft:instant_health 30 0');
    assert.equal(c[1], 'effect give @a minecraft:regeneration 30 0');
  });

  test('즉시 회복 2 30초 → instant_health amplifier 1 (긴 별칭 우선)', () => {
    assert.equal(first('즉시 회복 2 30초'), 'effect give @a minecraft:instant_health 30 1');
  });

  test('화염 저항 60초 → fire_resistance (저항 보다 긴 별칭 우선)', () => {
    assert.equal(first('화염 저항 60초'), 'effect give @a minecraft:fire_resistance 60 0');
  });

  test('저항 2 30초 → resistance amplifier 1', () => {
    assert.equal(first('저항 2 30초'), 'effect give @a minecraft:resistance 30 1');
  });

  test('재생 2 10초 → regeneration 10 1', () => {
    assert.equal(first('재생 2 10초'), 'effect give @a minecraft:regeneration 10 1');
  });

  test('힘 3 30초 → strength amplifier 2', () => {
    assert.equal(first('힘 3 30초'), 'effect give @a minecraft:strength 30 2');
  });

  test('점프 강화 2 30초 → jump_boost', () => {
    assert.equal(first('점프 강화 2 30초'), 'effect give @a minecraft:jump_boost 30 1');
  });

  test('투명화 30초 → invisibility', () => {
    assert.equal(first('투명화 30초'), 'effect give @a minecraft:invisibility 30 0');
  });

  test('채굴 속도 2 30초 → haste amplifier 1', () => {
    assert.equal(first('채굴 속도 2 30초'), 'effect give @a minecraft:haste 30 1');
  });

  test('어둠 10초 → darkness', () => {
    assert.equal(first('어둠 10초'), 'effect give @a minecraft:darkness 10 0');
  });

  test('천천히 낙하 30초 → slow_falling', () => {
    assert.equal(first('천천히 낙하 30초'), 'effect give @a minecraft:slow_falling 30 0');
  });

  test('수중 호흡 무한 2 → water_breathing infinite 1', () => {
    assert.equal(first('수중 호흡 무한 2'), 'effect give @a minecraft:water_breathing infinite 1');
  });

  test('흡수 4 60초 → absorption 60 3', () => {
    assert.equal(first('흡수 4 60초'), 'effect give @a minecraft:absorption 60 3');
  });

  test('돌고래의 우아함 30초 → dolphins_grace', () => {
    assert.equal(first('돌고래의 우아함 30초'), 'effect give @a minecraft:dolphins_grace 30 0');
  });

  test('영문 "speed 2 30 seconds" → 30 1', () => {
    assert.equal(first('speed 2 30 seconds'), 'effect give @a minecraft:speed 30 1');
  });

  test('영문 "strength ii 45s" → 45 1', () => {
    assert.equal(first('strength ii 45s'), 'effect give @a minecraft:strength 45 1');
  });

  test('신속 효과 제거 → effect clear @a minecraft:speed', () => {
    assert.equal(first('신속 효과 제거'), 'effect clear @a minecraft:speed');
  });

  test('모든 효과 제거 → effect clear @a', () => {
    assert.equal(first('모든 효과 제거'), 'effect clear @a');
  });

  test('가까운 플레이어에게 신속 2 30초 → @p', () => {
    assert.equal(first('가까운 플레이어에게 신속 2 30초'), 'effect give @p minecraft:speed 30 1');
  });

  test('나에게 신속 2 30초 → @s', () => {
    assert.equal(first('나에게 신속 2 30초'), 'effect give @s minecraft:speed 30 1');
  });

  test('무작위 플레이어에게 신속 30초 → @r', () => {
    assert.equal(first('무작위 플레이어에게 신속 30초'), 'effect give @r minecraft:speed 30 0');
  });

  test('명시적 @e[type=...] 선택자 유지', () => {
    assert.equal(first('@e[type=minecraft:villager]에게 신속 30초'), 'effect give @e[type=minecraft:villager] minecraft:speed 30 0');
  });

  test('.Steve에게 신속 2 30초 → Floodgate .Steve 대상 + 안내', () => {
    const r = naturalLanguageToCommands('.Steve에게 신속 2 30초');
    assert.equal(r.commands[0], 'effect give .Steve minecraft:speed 30 1');
    assert.ok(r.notes.some((n) => n.includes('Floodgate') || n.includes('베드락')));
  });

  test('Steve에게 신속 2 30초 → 기본 .Steve (모바일 접두사) + Floodgate 팁', () => {
    const r = naturalLanguageToCommands('Steve에게 신속 2 30초');
    assert.equal(r.commands[0], 'effect give .Steve minecraft:speed 30 1');
    assert.ok(r.notes.some((n) => n.includes('PC(Java)')));
  });

  test('PC Steve에게 신속 2 30초 → 점 없이 Steve', () => {
    assert.equal(first('PC Steve에게 신속 2 30초'), 'effect give Steve minecraft:speed 30 1');
  });

  test('베드락 스티브에게 신속 30초 → .스티브', () => {
    assert.equal(first('베드락 스티브에게 신속 30초'), 'effect give .스티브 minecraft:speed 30 0');
  });

  test('parseRomanNumeral I~X', () => {
    assert.equal(parseRomanNumeral('iv'), 4);
    assert.equal(parseRomanNumeral('VIII'), 8);
    assert.equal(parseRomanNumeral('x'), 10);
    assert.equal(parseRomanNumeral('xi'), null);
  });

  test('parseDurationFrom 초/분/시간/무한/영문', () => {
    assert.equal(parseDurationFrom('30초'), 30);
    assert.equal(parseDurationFrom('2분'), 120);
    assert.equal(parseDurationFrom('1시간'), 3600);
    assert.equal(parseDurationFrom('무한'), 'infinite');
    assert.equal(parseDurationFrom('infinite'), 'infinite');
    assert.equal(parseDurationFrom('90 seconds'), 90);
    assert.equal(parseDurationFrom('없음'), null);
  });

  test('parseLevelFrom 레벨/로마/bare 숫자', () => {
    assert.equal(parseLevelFrom('레벨 7'), 7);
    assert.equal(parseLevelFrom('3렙'), 3);
    assert.equal(parseLevelFrom('신속 III'), 3);
    assert.equal(parseLevelFrom('신속 2 30초'), 2);
    assert.equal(parseLevelFrom('신속 30초'), null);
  });

  console.log('== 2. kill · summon · give ==');

  test('반경 10블록 좀비 제거 → distance=..10 + type 필터', () => {
    assert.equal(first('반경 10블록 좀비 제거'), 'kill @e[type=minecraft:zombie,distance=..10]');
  });

  test('좀비 10마리 죽여 → 타입 필터 + 반경 미지정 안내', () => {
    const r = naturalLanguageToCommands('좀비 10마리 죽여');
    assert.equal(r.commands[0], 'kill @e[type=minecraft:zombie]');
    assert.ok(r.notes.some((n) => n.includes('반경')));
  });

  test('반경 5블록 좀비 주민 제거 → zombie_villager (좀비 보다 긴 별칭 우선)', () => {
    assert.equal(first('반경 5블록 좀비 주민 제거'), 'kill @e[type=minecraft:zombie_villager,distance=..5]');
  });

  test('반경 10블록 아이템 제거 → item', () => {
    assert.equal(first('반경 10블록 아이템 제거'), 'kill @e[type=minecraft:item,distance=..10]');
  });

  test('나 빼고 반경 10블록 몹 제거 → type=!minecraft:player', () => {
    assert.equal(first('나 빼고 반경 10블록 몹 제거'), 'kill @e[type=!minecraft:player,distance=..10]');
  });

  test('플레이어 죽여 → kill @a + danger 경고', () => {
    const r = naturalLanguageToCommands('플레이어 죽여');
    assert.equal(r.commands[0], 'kill @a');
    assert.equal(r.suggestions[0].warnings.length > 0, true);
  });

  test('좀비 3마리 소환 → summon 3줄 (중복 제거 안 함)', () => {
    const c = cmds('좀비 3마리 소환');
    assert.equal(c.length, 3);
    assert.equal(c[0], 'summon minecraft:zombie ~ ~ ~');
  });

  test('10 64 10에 좀비 소환 → 좌표 지정', () => {
    assert.equal(first('10 64 10에 좀비 소환'), 'summon minecraft:zombie 10 64 10');
  });

  test('고양이 소환 → cat', () => {
    assert.equal(first('고양이 소환'), 'summon minecraft:cat ~ ~ ~');
  });

  test('다이아몬드 64개 줘 → give @a diamond 64', () => {
    assert.equal(first('다이아몬드 64개 줘'), 'give @a minecraft:diamond 64');
  });

  test('나에게 에메랄드 10개 → give @s emerald 10', () => {
    assert.equal(first('나에게 에메랄드 10개'), 'give @s minecraft:emerald 10');
  });

  test('다이아몬드 검 지급 → diamond_sword (다이아몬드 보다 긴 별칭)', () => {
    assert.equal(first('다이아몬드 검 지급'), 'give @a minecraft:diamond_sword 1');
  });

  test('황금 사과 1스택 → 64개', () => {
    assert.equal(first('황금 사과 1스택'), 'give @a minecraft:golden_apple 64');
  });

  test('커맨드 블록 → command_block 지급 + 크리에이티브 안내', () => {
    const r = naturalLanguageToCommands('커맨드 블록');
    assert.equal(r.commands[0], 'give @a minecraft:command_block 1');
    assert.ok(r.notes.some((n) => n.includes('크리에이티브')));
  });

  test('커맨드 블록 지급 → 동일', () => {
    assert.equal(first('커맨드 블록 지급'), 'give @a minecraft:command_block 1');
  });

  console.log('== 3. time · weather · gamemode · difficulty · tp · title · say · op ==');

  test('밤→낮 → time set day', () => {
    assert.equal(first('밤→낮'), 'time set day');
  });

  test('밤으로 바꿔 → time set night', () => {
    assert.equal(first('밤으로 바꿔'), 'time set night');
  });

  test('시간 정오로 → time set noon', () => {
    assert.equal(first('시간 정오로'), 'time set noon');
  });

  test('자정으로 시간 → time set midnight', () => {
    assert.equal(first('자정으로 시간'), 'time set midnight');
  });

  test('시간 멈춰 → gamerule doDaylightCycle false', () => {
    assert.equal(first('시간 멈춰'), 'gamerule doDaylightCycle false');
  });

  test('시간 1000으로 설정 → time set 1000', () => {
    assert.equal(first('시간 1000으로 설정'), 'time set 1000');
  });

  test('맑음 → weather clear', () => {
    assert.equal(first('맑음'), 'weather clear');
  });

  test('천둥 → weather thunder', () => {
    assert.equal(first('천둥'), 'weather thunder');
  });

  test('비 오게 해줘 → weather rain', () => {
    assert.equal(first('비 오게 해줘'), 'weather rain');
  });

  test('비 60초 → weather rain 60', () => {
    assert.equal(first('비 60초'), 'weather rain 60');
  });

  test('크리에이티브로 바꿔 → gamemode creative @a', () => {
    assert.equal(first('크리에이티브로 바꿔'), 'gamemode creative @a');
  });

  test('스티브에게 서바이벌로 → gamemode survival .스티브', () => {
    assert.equal(first('스티브에게 서바이벌로'), 'gamemode survival .스티브');
  });

  test('난이도 어려움 → difficulty hard', () => {
    assert.equal(first('난이도 어려움'), 'difficulty hard');
  });

  test('난이도 평화로움 → difficulty peaceful', () => {
    assert.equal(first('난이도 평화로움'), 'difficulty peaceful');
  });

  test('10 64 10으로 텔레포트 → tp @s 10 64 10', () => {
    assert.equal(first('10 64 10으로 텔레포트'), 'tp @s 10 64 10');
  });

  test('타이틀 \'환영합니다\' 띄워 → title JSON text', () => {
    assert.equal(first("타이틀 '환영합니다' 띄워"), 'title @a title {"text":"환영합니다"}');
  });

  test('액션바 "안녕" → actionbar', () => {
    assert.equal(first('액션바 "안녕"'), 'title @a actionbar {"text":"안녕"}');
  });

  test('부제목 "반가워" → subtitle', () => {
    assert.equal(first('부제목 "반가워"'), 'title @a subtitle {"text":"반가워"}');
  });

  test('공지: 서버 점검 10분 → say', () => {
    assert.equal(first('공지: 서버 점검 10분'), 'say 서버 점검 10분');
  });

  test('스티브에게 OP → op .스티브', () => {
    assert.equal(first('스티브에게 OP'), 'op .스티브');
  });

  test('스티브 관리자 해제 → deop .스티브', () => {
    assert.equal(first('스티브 관리자 해제'), 'deop .스티브');
  });

  test('OP 줘 (닉네임 없음) → .닉네임 자리표시자 + 안내', () => {
    const r = naturalLanguageToCommands('OP 줘');
    assert.equal(r.commands[0], 'op .닉네임');
    assert.ok(r.notes.some((n) => n.includes('닉네임')));
  });

  console.log('== 4. gamerule (채팅 알림 끄기 / 커맨드 알림 끄기) ==');

  test('채팅 알림 끄기 → gamerule commandBlockOutput false', () => {
    assert.deepEqual(cmds('채팅 알림 끄기'), ['gamerule commandBlockOutput false']);
  });

  test('커맨드 알림 끄기 → gamerule sendCommandFeedback false', () => {
    assert.deepEqual(cmds('커맨드 알림 끄기'), ['gamerule sendCommandFeedback false']);
  });

  test('명령어 피드백 끄기 → gamerule sendCommandFeedback false', () => {
    assert.deepEqual(cmds('명령어 피드백 끄기'), ['gamerule sendCommandFeedback false']);
  });

  test('커맨드 블록 출력 끄기 → commandBlockOutput false (give 명령어가 섞이지 않음)', () => {
    assert.deepEqual(cmds('커맨드 블록 출력 끄기'), ['gamerule commandBlockOutput false']);
  });

  test('알림 모두 끄기 → 두 gamerule 모두', () => {
    assert.deepEqual(cmds('알림 모두 끄기'), ['gamerule commandBlockOutput false', 'gamerule sendCommandFeedback false']);
  });

  test('채팅 알림 켜기 → commandBlockOutput true', () => {
    assert.deepEqual(cmds('채팅 알림 켜기'), ['gamerule commandBlockOutput true']);
  });

  test('gamerule 결과는 safe 판정', () => {
    assert.equal(analyzeCommandSafety('gamerule commandBlockOutput false').level, 'safe');
    assert.equal(analyzeCommandSafety('gamerule sendCommandFeedback false').level, 'safe');
  });

  console.log('== 5. 미인식 · 힌트 · Google URL · 인젝션 ==');

  test('미인식 문장 → matched=false + hints + googleUrl', () => {
    const r = naturalLanguageToCommands('블록을 하늘로 띄워줘');
    assert.equal(r.matched, false);
    assert.equal(r.ok, false);
    assert.equal(r.commands.length, 0);
    assert.ok(r.hints.length >= 1);
    assert.ok(r.googleUrl.startsWith('https://www.google.com/search?q=minecraft+java+command+'));
  });

  test('빈 입력 → matched=false (예외 없음)', () => {
    const r = naturalLanguageToCommands('   \n\t ');
    assert.equal(r.matched, false);
    assert.equal(r.commands.length, 0);
  });

  test('buildGoogleSearchUrl: 한글 인코딩 + + 구분자 + 개행 제거', () => {
    const u = buildGoogleSearchUrl('신속 2\n30초');
    assert.ok(u.startsWith('https://www.google.com/search?q=minecraft+java+command+'));
    assert.ok(!u.includes('\n'));
    assert.ok(!u.includes(' '));
    assert.ok(u.includes(encodeURIComponent('신속')));
  });

  test('자연어 입력 인젝션(널바이트/세미콜론/개행) → stop 이 만들어지지 않음', () => {
    const r = naturalLanguageToCommands('신속 2 30초\u0000\n; stop');
    assert.deepEqual(r.commands, ['effect give @a minecraft:speed 30 1']);
  });

  test('결합 요청: "신속 2 30초 주고 다이아몬드 64개" → effect + give 2개', () => {
    const c = cmds('신속 2 30초 주고 다이아몬드 64개');
    assert.equal(c.length, 2);
    assert.equal(c[0], 'effect give @a minecraft:speed 30 1');
    assert.equal(c[1], 'give @a minecraft:diamond 64');
  });

  console.log('== 6. analyzeCommandSafety ==');

  test('stop → danger', () => {
    assert.equal(analyzeCommandSafety('stop').level, 'danger');
  });
  test('/stop (슬래시 포함) → danger', () => {
    assert.equal(analyzeCommandSafety('/stop').level, 'danger');
  });
  test('ban Steve → danger', () => {
    assert.equal(analyzeCommandSafety('ban Steve').level, 'danger');
  });
  test('ban-ip 1.2.3.4 → danger', () => {
    assert.equal(analyzeCommandSafety('ban-ip 1.2.3.4').level, 'danger');
  });
  test('필터 없는 kill @e → danger', () => {
    assert.equal(analyzeCommandSafety('kill @e').level, 'danger');
  });
  test('kill @e[type=minecraft:zombie] → safe', () => {
    assert.equal(analyzeCommandSafety('kill @e[type=minecraft:zombie]').level, 'safe');
  });
  test('kill @e[type=minecraft:zombie,distance=..10] → safe', () => {
    assert.equal(analyzeCommandSafety('kill @e[type=minecraft:zombie,distance=..10]').level, 'safe');
  });
  test('kill @e[type=!minecraft:player,distance=..10] → caution (플레이어 제외 전체)', () => {
    assert.equal(analyzeCommandSafety('kill @e[type=!minecraft:player,distance=..10]').level, 'caution');
  });
  test('kill @a → danger', () => {
    assert.equal(analyzeCommandSafety('kill @a').level, 'danger');
  });
  test('kill @e[distance=..10] (type 없음) → danger', () => {
    assert.equal(analyzeCommandSafety('kill @e[distance=..10]').level, 'danger');
  });
  test('kill @e[type=minecraft:player] → danger', () => {
    assert.equal(analyzeCommandSafety('kill @e[type=minecraft:player]').level, 'danger');
  });
  test('execute as @a run stop → danger (내부 명령 검사)', () => {
    assert.equal(analyzeCommandSafety('execute as @a run stop').level, 'danger');
  });
  test('op Steve → caution', () => {
    assert.equal(analyzeCommandSafety('op Steve').level, 'caution');
  });
  test('세미콜론 인젝션 포함 명령 → danger', () => {
    assert.equal(analyzeCommandSafety('effect give @a speed 30 1; stop').level, 'danger');
  });
  test('여러 줄 중 danger 하나면 전체 danger', () => {
    const a = analyzeCommandSafety('effect give @a speed 30 1\nstop');
    assert.equal(a.level, 'danger');
    assert.ok(a.reasons.length >= 1);
  });
  test('안전한 명령(weather clear) → safe', () => {
    assert.equal(analyzeCommandSafety('weather clear').level, 'safe');
  });

  console.log('== 7. extractCommandsFromText ==');

  test('여러 줄 + 불릿/번호 + 백틱에서 추출 + 줄 번호', () => {
    const raw = [
      'Minecraft 명령어 예시:',
      '1. /effect give @a minecraft:speed 30 1',
      '- `give @a minecraft:diamond 64`',
      '그리고 채팅에 /weather clear 를 입력합니다.',
      'This will give you a diamond in game.',
    ].join('\n');
    const list = extractCommandsFromText(raw);
    assert.deepEqual(list.map((c) => c.command), [
      'effect give @a minecraft:speed 30 1',
      'give @a minecraft:diamond 64',
      'weather clear',
    ]);
    assert.equal(list[0].line, 2);
    assert.equal(list[0].source, 'slash');
    assert.equal(list[1].source, 'keyword');
  });

  test('산문 "give me a diamond" 는 후보가 아니다', () => {
    const list = extractCommandsFromText('Please give me a diamond sword in the game');
    assert.equal(list.length, 0);
  });

  test('인젝션: 한 줄 안의 ; 와 널바이트를 잘라내고 sanitized/removed 표시', () => {
    const list = extractCommandsFromText('effect give @a speed 30 1; stop\u0000kill @a');
    assert.equal(list.length, 1);
    assert.equal(list[0].command, 'effect give @a speed 30 1');
    assert.equal(list[0].sanitized, true);
    assert.ok(list[0].removed.includes('세미콜론'));
    assert.ok(list[0].removed.includes('널바이트'));
    assert.equal(list[0].risk, 'safe');
  });

  test('위험 명령 경고: stop · ban · 필터 없는 kill @e', () => {
    const list = extractCommandsFromText('/stop\n/ban Steve\n/kill @e');
    assert.equal(list.length, 3);
    assert.equal(list[0].risk, 'danger');
    assert.equal(list[1].risk, 'danger');
    assert.equal(list[2].risk, 'danger');
    assert.ok(list[2].warnings.some((w) => w.includes('kill @e')));
  });

  test('안전한 kill(타입+거리 필터)은 safe', () => {
    const list = extractCommandsFromText('/kill @e[type=minecraft:zombie,distance=..10]');
    assert.equal(list.length, 1);
    assert.equal(list[0].risk, 'safe');
  });

  test('자리표시자 <player> 경고', () => {
    const list = extractCommandsFromText('effect give <player> minecraft:speed 30 1');
    assert.equal(list.length, 1);
    assert.ok(list[0].warnings.some((w) => w.includes('자리표시자')));
  });

  test('중복 명령어 제거 + 스타일링/코드펜스 무시', () => {
    const raw = '```\n/effect give @a speed 30 1\n```\n/effect give @a speed 30 1';
    const list = extractCommandsFromText(raw);
    assert.equal(list.length, 1);
  });

  test('후보 0개면 빈 배열', () => {
    assert.deepEqual(extractCommandsFromText('그냥 평범한 문장입니다.'), []);
    assert.deepEqual(extractCommandsFromText(''), []);
  });

  test('say / gamerule / execute / title 도 추출', () => {
    const raw = '/say 서버 점검\n/gamerule commandBlockOutput false\n/execute as @a run effect give @a speed 10 0\n/title @a title {"text":"환영"}';
    const list = extractCommandsFromText(raw);
    assert.deepEqual(list.map((c) => c.command), [
      'say 서버 점검',
      'gamerule commandBlockOutput false',
      'execute as @a run effect give @a speed 10 0',
      'title @a title {"text":"환영"}',
    ]);
  });

  console.log('== 8. localStorage ON/OFF (command_block_enabled) ==');

  test('키 이름은 command_block_enabled', () => {
    assert.equal(COMMAND_BLOCK_ENABLED_KEY, 'command_block_enabled');
  });

  test('저장값 없음 → 기본값 true', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    assert.equal(loadCommandBlockEnabled(storage), DEFAULT_COMMAND_BLOCK_ENABLED);
    assert.equal(DEFAULT_COMMAND_BLOCK_ENABLED, true);
  });

  test('save false → load false (같은 키)', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    assert.equal(saveCommandBlockEnabled(false, storage), true);
    assert.equal(mem.get('command_block_enabled'), 'false');
    assert.equal(loadCommandBlockEnabled(storage), false);
    assert.equal(saveCommandBlockEnabled(true, storage), true);
    assert.equal(loadCommandBlockEnabled(storage), true);
  });

  test('저장값 별칭(on/off/1/0) · 깨진 값 → 기본값', () => {
    const mk = (v: string) => ({ getItem: () => v, setItem: () => {} });
    assert.equal(loadCommandBlockEnabled(mk('off')), false);
    assert.equal(loadCommandBlockEnabled(mk('0')), false);
    assert.equal(loadCommandBlockEnabled(mk('on')), true);
    assert.equal(loadCommandBlockEnabled(mk('garbage')), true);
  });

  test('storage 없음/예외 → 기본값으로 안전', () => {
    assert.equal(loadCommandBlockEnabled(null), true);
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    assert.equal(loadCommandBlockEnabled(throwing), true);
    assert.equal(saveCommandBlockEnabled(false, throwing), false);
  });

  console.log('== 9. 선택형 AI API (모의 fetch) ==');

  const okCfg: AiCommandConfig = {
    kind: 'openai_compat',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.1',
    apiKey: 'sk-secret-abcd1234',
    connected: true,
    label: 'Ollama',
  };

  function mockFetch(status: number, body: unknown, capture?: (url: string, init: any) => void): typeof fetch {
    return (async (url: any, init: any) => {
      if (capture) capture(String(url), init);
      return { ok: status >= 200 && status < 300, status, json: async () => body };
    }) as unknown as typeof fetch;
  }

  await testAsync('AI 미연결 → ok:false, reason "AI 미연결" (fetch 호출 안 함)', async () => {
    let called = false;
    const f = (async () => { called = true; return { ok: true, status: 200, json: async () => ({}) }; }) as unknown as typeof fetch;
    const r = await requestAiCommandDraft({ ...okCfg, connected: false }, '신속 2 30초', { fetchImpl: f });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'AI 미연결');
    assert.equal(called, false);
  });

  await testAsync('OpenAI 호환 성공 → /chat/completions 호출 · 커맨드 파싱', async () => {
    let seen: any = null;
    const f = mockFetch(200, { choices: [{ message: { content: '```\n/effect give @a minecraft:speed 30 1\n```' } }] }, (url, init) => { seen = { url, init }; });
    const r = await requestAiCommandDraft(okCfg, '신속 2 30초', { fetchImpl: f });
    assert.equal(r.ok, true);
    assert.deepEqual(r.commands, ['effect give @a minecraft:speed 30 1']);
    assert.ok(seen);
    assert.equal(seen!.url, 'http://localhost:11434/v1/chat/completions');
    assert.equal(seen!.init.headers.Authorization, 'Bearer sk-secret-abcd1234');
    const body = JSON.parse(seen!.init.body);
    assert.ok(body.messages[0].content.includes('마인크래프트 Java'));
  });

  await testAsync('Gemini 성공 → :generateContent + x-goog-api-key 헤더', async () => {
    let seen: any = null;
    const f = mockFetch(200, { candidates: [{ content: { parts: [{ text: '/weather clear' }] } }] }, (url, init) => { seen = { url, init }; });
    const cfg: AiCommandConfig = { kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com', model: 'gemini-2.0-flash', apiKey: 'AIzaTESTKEY123456', connected: true };
    const r = await requestAiCommandDraft(cfg, '맑음', { fetchImpl: f });
    assert.equal(r.ok, true);
    assert.deepEqual(r.commands, ['weather clear']);
    assert.ok(seen!.url.includes('/v1beta/models/gemini-2.0-flash:generateContent'));
    assert.equal(seen!.init.headers['x-goog-api-key'], 'AIzaTESTKEY123456');
  });

  await testAsync('Anthropic 성공 → /v1/messages + x-api-key 헤더', async () => {
    let seen: any = null;
    const f = mockFetch(200, { content: [{ text: 'give @a minecraft:diamond 1' }] }, (url, init) => { seen = { url, init }; });
    const cfg: AiCommandConfig = { kind: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-5', apiKey: 'sk-ant-123456', connected: true };
    const r = await requestAiCommandDraft(cfg, '다이아', { fetchImpl: f });
    assert.equal(r.ok, true);
    assert.deepEqual(r.commands, ['give @a minecraft:diamond 1']);
    assert.equal(seen!.url, 'https://api.anthropic.com/v1/messages');
    assert.equal(seen!.init.headers['x-api-key'], 'sk-ant-123456');
  });

  await testAsync('HTTP 500 오류 → ok:false + 사유(키 노출 없음)', async () => {
    const f = mockFetch(500, { error: { message: 'bad key sk-secret-abcd1234' } });
    const r = await requestAiCommandDraft(okCfg, '신속', { fetchImpl: f });
    assert.equal(r.ok, false);
    assert.ok(r.reason.includes('HTTP 500'));
    assert.ok(!r.reason.includes('sk-secret-abcd1234'));
  });

  await testAsync('네트워크 예외(키 포함 메시지) → 마스킹 후 사유 반환', async () => {
    const f = (async () => { throw new Error('connect failed for key sk-secret-abcd1234'); }) as unknown as typeof fetch;
    const r = await requestAiCommandDraft(okCfg, '신속', { fetchImpl: f });
    assert.equal(r.ok, false);
    assert.ok(!r.reason.includes('sk-secret-abcd1234'));
    assert.ok(r.reason.includes('***'));
  });

  await testAsync('AI가 위험 명령(stop)만 제시 → 사용하지 않고 ok:false', async () => {
    const f = mockFetch(200, { choices: [{ message: { content: 'stop' } }] });
    const r = await requestAiCommandDraft(okCfg, '서버 끄기', { fetchImpl: f });
    assert.equal(r.ok, false);
    assert.ok(r.reason.includes('위험'));
  });

  await testAsync('AI 응답에 명령어 없음 → ok:false 사유', async () => {
    const f = mockFetch(200, { choices: [{ message: { content: '죄송하지만 잘 모르겠습니다.' } }] });
    const r = await requestAiCommandDraft(okCfg, '뭐지', { fetchImpl: f });
    assert.equal(r.ok, false);
    assert.ok(r.reason.length > 0);
  });

  await testAsync('빈 요청 · 잘못된 주소 · JSON 아님 → 안전하게 ok:false', async () => {
    const f = mockFetch(200, {});
    assert.equal((await requestAiCommandDraft(okCfg, '   ', { fetchImpl: f })).ok, false);
    assert.equal((await requestAiCommandDraft({ ...okCfg, baseUrl: 'ftp://x' }, '신속', { fetchImpl: f })).ok, false);
    const badJson = (async () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } })) as unknown as typeof fetch;
    const r = await requestAiCommandDraft(okCfg, '신속', { fetchImpl: badJson });
    assert.equal(r.ok, false);
    assert.ok(r.reason.includes('JSON'));
  });

  test('maskSecret: sk- / AIza / 전달된 키 마스킹', () => {
    assert.equal(maskSecret('oops sk-abcdef123456', 'sk-abcdef123456'), 'oops ***');
    assert.ok(!maskSecret('AIzaABCDEFGHIJKLMNOP').includes('AIzaABCDEFGHIJKLMNOP'));
  });

  test('buildAiCommandMessages: system + user, 위험 명령 금지 규칙 포함', () => {
    const msgs = buildAiCommandMessages('신속 2 30초');
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0].role, 'system');
    assert.equal(msgs[1].content, '신속 2 30초');
    assert.ok(AI_COMMAND_SYSTEM_PROMPT.includes('stop'));
    assert.ok(AI_COMMAND_SYSTEM_PROMPT.includes('Floodgate'));
  });

  console.log('\n==========================================');
  console.log(`RESULT: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
  console.log('==========================================');
  if (failures.length > 0) {
    console.log('FAILURES:');
    for (const f of failures) console.log(` - ${f.name}: ${f.msg}`);
  }
  process.exit(fail > 0 ? 1 : 0);
}

void main();
