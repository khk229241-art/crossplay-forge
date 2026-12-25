#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""net_autofix.py — CrossPlay Forge 원클릭 네트워크 자동 진단·설정 (v12.5)

같은 집 Wi-Fi 에서는 되는데 다른 집 친구 폰에서
`Terracotta (InitialConnection-149)` 가 뜨는 문제를 한 번에 진단·설정합니다.

  * 로컬 IPv4 자동 탐지 (UDP socket connect 트릭 — 패킷 전송 없음)
  * 외부 공인 IP 조회 (짧은 타임아웃 HTTPS 공개 API 2곳 폴백, 실패 시 미확인)
  * SSDP UPnP IGD 자동 탐색 + GetExternalIPAddress + AddPortMapping 시도
      - 19132/TCP · 19132/UDP · 25565/TCP
      - SOAP XML 직접 처리 (외부 패키지 0 — 순수 Python 표준 라이브러리)
  * 이중 공유기 / 통신사 CGNAT 자동 판별
      - 공유기 WAN IP 와 외부 공인 IP 비교
      - 사설 대역(10. · 172.16–31. · 192.168. · 100.64–127 CGNAT) 판별
  * 로컬 TCP 19132 시그널링 대기 여부 확인 (Geyser NetherNet TCP listen 체크)
  * 접속 주소 자동 분리 출력
      - 같은 집 Wi-Fi 용: {local_ip}:19132
      - 다른 집 친구 용: {public_ip}:19132
  * UPnP 실패 / CGNAT 시 다음 조치 안내
      - 공유기 TCP+UDP 19132 수동 포워딩 또는 Playit.gg / 오라클 클라우드 24시간 무료 서버

사용법:
  python3 tools/net_autofix.py [--dry-run] [--json] [--check-only]
  python  tools\\net_autofix.py [--dry-run] [--json] [--check-only]

옵션:
  --dry-run     실제 포트 매핑(AddPortMapping) 없이 계획만 확인합니다.
  --check-only  UPnP/공인 IP 조회 없이 로컬 정보만 빠르게 확인합니다.
  --json        결과를 JSON 으로 출력합니다.
  --timeout N   네트워크 조회 타임아웃(초, 기본 2.0)
  -h, --help    이 도움말을 출력합니다.

종료 코드: 0 진단 완료 · 1 사용법 오류 · 2 치명적 오류
"""
from __future__ import annotations

import argparse
import json
import re
import socket
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

TOOL_VERSION = "12.5"

# (외부 포트, 프로토콜, 설명)
PORT_MAPPINGS: Tuple[Tuple[int, str, str], ...] = (
    (19132, "TCP", "CrossPlay Bedrock NetherNet (signaling)"),
    (19132, "UDP", "CrossPlay Bedrock NetherNet (game)"),
    (25565, "TCP", "CrossPlay Java Edition"),
)

LAN_ADDRESS_PORT = 19132
JAVA_PORT = 25565

# 공인 IP 조회 API — 짧은 타임아웃, 순서대로 폴백
PUBLIC_IP_APIS: Tuple[str, ...] = (
    "https://api.ipify.org",
    "https://ifconfig.me/ip",
    "https://icanhazip.com",
)

SSDP_ADDR = ("239.255.255.250", 1900)
SSDP_MX = 1.5
IGD_SEARCH_TARGETS: Tuple[str, ...] = (
    "urn:schemas-upnp-org:device:InternetGatewayDevice:1",
    "urn:schemas-upnp-org:device:InternetGatewayDevice:2",
)

IPV4_RE = re.compile(r"^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$")

USER_AGENT = "CrossPlayForge-net_autofix/12.5"


class UpnpError(Exception):
    """UPnP SOAP 호출 실패."""


# ---------------------------------------------------------------------------
# IP 판별 도우미
# ---------------------------------------------------------------------------

def is_valid_ipv4(value: Optional[str]) -> bool:
    return bool(value) and bool(IPV4_RE.match(str(value).strip()))


def _ip_to_int(ip: str) -> Optional[int]:
    if not is_valid_ipv4(ip):
        return None
    a, b, c, d = (int(x) for x in ip.strip().split("."))
    return (a << 24) | (b << 16) | (c << 8) | d


def is_cgnat_ipv4(ip: Optional[str]) -> bool:
    """100.64.0.0/10 (통신사 CGNAT 대역) 여부."""
    n = _ip_to_int(ip or "")
    if n is None:
        return False
    return (100 << 24 | 64 << 16) <= n <= (100 << 24 | 127 << 16 | 255 << 8 | 255)


def is_private_ipv4(ip: Optional[str]) -> bool:
    """RFC1918 사설 대역 + CGNAT + 루프백 + 링크로컬."""
    n = _ip_to_int(ip or "")
    if n is None:
        return False
    ranges = (
        ((10, 0, 0, 0), (10, 255, 255, 255)),
        ((172, 16, 0, 0), (172, 31, 255, 255)),
        ((192, 168, 0, 0), (192, 168, 255, 255)),
        ((100, 64, 0, 0), (100, 127, 255, 255)),
        ((127, 0, 0, 0), (127, 255, 255, 255)),
        ((169, 254, 0, 0), (169, 254, 255, 255)),
    )
    for lo, hi in ranges:
        lo_n = (lo[0] << 24) | (lo[1] << 16) | (lo[2] << 8) | lo[3]
        hi_n = (hi[0] << 24) | (hi[1] << 16) | (hi[2] << 8) | hi[3]
        if lo_n <= n <= hi_n:
            return True
    return False


def classify_wan(wan_ip: Optional[str], public_ip: Optional[str]) -> Dict[str, str]:
    """공유기 WAN IP 와 외부 공인 IP 를 비교해 상태를 분류한다.

    code:
      public_ok   — 공유기 WAN IP == 공인 IP (정상 공인 IP)
      cgnat       — 공유기 WAN IP 가 100.64–127 대역 (통신사 CGNAT)
      double_nat  — 공유기 WAN IP 가 사설 IP 이거나 공인 IP 와 다름 (이중 공유기/NAT)
      unknown     — UPnP 로 WAN IP 를 못 얻음 (판별 불가)
    """
    if not wan_ip:
        return {
            "code": "unknown",
            "label": "공유기 WAN IP 미확인",
            "detail": "UPnP 로 공유기 외부 주소를 얻지 못했습니다(공유기 UPnP 꺼짐 또는 미지원 가능).",
        }
    if is_cgnat_ipv4(wan_ip):
        return {
            "code": "cgnat",
            "label": "통신사 CGNAT 의심",
            "detail": f"공유기 WAN IP {wan_ip} 가 통신사 CGNAT 대역(100.64.0.0/10)입니다.",
        }
    if is_private_ipv4(wan_ip):
        return {
            "code": "double_nat",
            "label": "이중 공유기(NAT) 의심",
            "detail": f"공유기 WAN IP {wan_ip} 가 사설 대역입니다(모뎀 공유기 + 공유기 이중 구조).",
        }
    if public_ip and wan_ip != public_ip:
        return {
            "code": "double_nat",
            "label": "이중 NAT / CGNAT 의심",
            "detail": f"공유기 WAN IP {wan_ip} 와 외부 공인 IP {public_ip} 가 다릅니다.",
        }
    if public_ip and wan_ip == public_ip:
        return {
            "code": "public_ok",
            "label": "공인 IP 정상",
            "detail": f"공유기 WAN IP 와 공인 IP 가 같습니다({wan_ip}).",
        }
    return {
        "code": "unknown",
        "label": "공인 IP 미확인",
        "detail": f"공유기 WAN IP {wan_ip} 는 확인했지만 외부 공인 IP 조회에 실패했습니다.",
    }


# ---------------------------------------------------------------------------
# 로컬 IPv4 / 공인 IP / TCP listen 확인
# ---------------------------------------------------------------------------

def detect_local_ipv4(probe_host: str = "8.8.8.8", probe_port: int = 80) -> str:
    """UDP socket connect 트릭 — 실제 패킷은 보내지 않고 라우팅되는 로컬 IP 만 얻는다."""
    sock = None
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.2)
        sock.connect((probe_host, probe_port))
        ip = sock.getsockname()[0]
        if is_valid_ipv4(ip):
            return ip
    except OSError:
        pass
    finally:
        if sock is not None:
            try:
                sock.close()
            except OSError:
                pass
    try:
        ip = socket.gethostbyname(socket.gethostname())
        if is_valid_ipv4(ip) and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    return "127.0.0.1"


def _http_get_text(url: str, timeout: float) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # nosec - 공개 IP 조회 API 고정 목록
        data = resp.read(256)
    return data.decode("utf-8", errors="replace").strip()


def get_public_ip(timeout: float = 2.0, apis: Sequence[str] = PUBLIC_IP_APIS) -> Optional[str]:
    """짧은 타임아웃의 HTTPS 공개 API 로 공인 IP 조회. 모두 실패하면 None."""
    for url in apis:
        try:
            text = _http_get_text(url, timeout)
            m = re.search(r"\b(\d{1,3}(?:\.\d{1,3}){3})\b", text)
            if m and is_valid_ipv4(m.group(1)):
                return m.group(1)
        except (urllib.error.URLError, OSError, ValueError, TimeoutError):
            continue
    return None


def check_local_port_listening(port: int = LAN_ADDRESS_PORT, host: str = "127.0.0.1", timeout: float = 0.4) -> bool:
    """로컬 TCP 포트(19132)가 listen 중인지 확인 (Geyser NetherNet 시그널링)."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


# ---------------------------------------------------------------------------
# SSDP + UPnP IGD
# ---------------------------------------------------------------------------

def build_msearch(target: str = IGD_SEARCH_TARGETS[0], mx: float = SSDP_MX) -> bytes:
    return (
        "M-SEARCH * HTTP/1.1\r\n"
        "HOST: 239.255.255.250:1900\r\n"
        'MAN: "ssdp:discover"\r\n'
        f"MX: {int(max(1, mx))}\r\n"
        f"ST: {target}\r\n"
        "\r\n"
    ).encode("utf-8")


def parse_ssdp_response(raw: bytes | str) -> Dict[str, str]:
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", errors="replace")
    headers: Dict[str, str] = {}
    for line in raw.replace("\r\n", "\n").split("\n")[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    return headers


def ssdp_discover(timeout: float = 1.5, targets: Iterable[str] = IGD_SEARCH_TARGETS) -> List[str]:
    """SSDP M-SEARCH 로 UPnP IGD 의 LOCATION URL 목록을 돌려준다 (탐색 실패 시 [])."""
    locations: List[str] = []
    for target in targets:
        sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.settimeout(timeout)
            sock.sendto(build_msearch(target), SSDP_ADDR)
            while True:
                try:
                    data, _addr = sock.recvfrom(4096)
                except socket.timeout:
                    break
                except OSError:
                    break
                headers = parse_ssdp_response(data)
                loc = headers.get("location", "").strip()
                if loc and loc not in locations:
                    locations.append(loc)
        except OSError:
            continue
        finally:
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass
        if locations:
            break
    return locations


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _parse_url_base(url: str) -> str:
    m = re.match(r"^(https?://[^/]+)", url or "")
    return m.group(1) if m else ""


def find_igd_services(xml_bytes: bytes, description_url: str) -> List[Dict[str, str]]:
    """device description XML 에서 WANIPConnection / WANPPPConnection 서비스를 찾는다."""
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        return []
    base = _parse_url_base(description_url)
    out: List[Dict[str, str]] = []
    for service in root.iter():
        if _local_name(service.tag) != "service":
            continue
        info: Dict[str, str] = {}
        for child in service:
            name = _local_name(child.tag)
            if name in ("serviceType", "controlURL", "eventSubURL", "serviceId"):
                info[name] = (child.text or "").strip()
        stype = info.get("serviceType", "")
        if "WANIPConnection" in stype or "WANPPPConnection" in stype:
            ctrl = info.get("controlURL", "")
            if ctrl and not re.match(r"^https?://", ctrl):
                ctrl = base.rstrip("/") + "/" + ctrl.lstrip("/")
            info["controlURL"] = ctrl
            out.append(info)
    return out


def _soap_envelope(service_type: str, action: str, args: Iterable[Tuple[str, str]]) -> bytes:
    body_args = "".join(f"<{k}>{_xml_escape(v)}</{k}>" for k, v in args)
    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" '
        's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">'
        f'<s:Body><u:{action} xmlns:u="{service_type}">{body_args}</u:{action}></s:Body>'
        "</s:Envelope>"
    ).encode("utf-8")


def _xml_escape(value: str) -> str:
    return (
        str(value)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def parse_soap_response(xml_bytes: bytes) -> Dict[str, str]:
    """SOAP 응답 XML 에서 로컬 태그명 → 값 매핑을 돌려준다."""
    root = ET.fromstring(xml_bytes)
    result: Dict[str, str] = {}
    for el in root.iter():
        name = _local_name(el.tag)
        if name in ("Envelope", "Body"):
            continue
        if len(list(el)) == 0 and el.text is not None:
            result[name] = el.text.strip()
    return result


def soap_call(
    control_url: str,
    service_type: str,
    action: str,
    args: Iterable[Tuple[str, str]] = (),
    timeout: float = 2.5,
) -> Dict[str, str]:
    """SOAP 1.1 호출. 실패 시 UpnpError."""
    payload = _soap_envelope(service_type, action, args)
    req = urllib.request.Request(
        control_url,
        data=payload,
        method="POST",
        headers={
            "Content-Type": 'text/xml; charset="utf-8"',
            "SOAPAction": f'"{service_type}#{action}"',
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # nosec - 사용자가 지정한 로컬 공유기 제어 URL
            body = resp.read(64 * 1024)
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read(1024).decode("utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            detail = ""
        raise UpnpError(f"HTTP {exc.code}: {detail[:200]}") from exc
    except (urllib.error.URLError, OSError, TimeoutError) as exc:
        raise UpnpError(str(exc)) from exc
    try:
        return parse_soap_response(body)
    except ET.ParseError as exc:
        raise UpnpError(f"SOAP 응답 파싱 실패: {exc}") from exc


def select_igd_control(services: Sequence[Dict[str, str]]) -> Optional[Dict[str, str]]:
    """제어 URL 이 있는 WANIPConnection 서비스를 우선 선택."""
    fallback = None
    for svc in services:
        if not svc.get("controlURL"):
            continue
        if "WANIPConnection" in svc.get("serviceType", ""):
            return svc
        if fallback is None:
            fallback = svc
    return fallback


def upnp_get_external_ip(svc: Dict[str, str], timeout: float = 2.5) -> Optional[str]:
    try:
        res = soap_call(svc["controlURL"], svc["serviceType"], "GetExternalIPAddress", (), timeout)
    except UpnpError:
        return None
    ip = res.get("NewExternalIPAddress", "")
    return ip if is_valid_ipv4(ip) else None


def upnp_add_port_mapping(
    svc: Dict[str, str],
    external_port: int,
    protocol: str,
    internal_client: str,
    internal_port: Optional[int] = None,
    description: str = "CrossPlay Forge",
    lease_duration: int = 3600,
    timeout: float = 2.5,
) -> Tuple[bool, str]:
    """AddPortMapping 시도 → (성공 여부, 상세 메시지)."""
    args = [
        ("NewRemoteHost", ""),
        ("NewExternalPort", str(external_port)),
        ("NewProtocol", protocol.upper()),
        ("NewInternalPort", str(internal_port if internal_port is not None else external_port)),
        ("NewInternalClient", internal_client),
        ("NewEnabled", "1"),
        ("NewPortMappingDescription", description),
        ("NewLeaseDuration", str(int(lease_duration))),
    ]
    try:
        res = soap_call(svc["controlURL"], svc["serviceType"], "AddPortMapping", args, timeout)
    except UpnpError as exc:
        return False, str(exc)
    err = res.get("errorCode") or res.get("ErrorCode")
    if err:
        return False, f"SOAP error {err}"
    return True, f"{external_port}/{protocol.upper()} → {internal_client}:{internal_port or external_port}"


# ---------------------------------------------------------------------------
# 종합 진단
# ---------------------------------------------------------------------------

def _advice_for_wan(code: str) -> List[str]:
    if code == "cgnat":
        return [
            "통신사 CGNAT 환경입니다. 공유기 포트포워딩만으로는 외부 접속이 어렵습니다.",
            "대안 1: Playit.gg 터널 (터널 2개 — Java TCP 25565 · Bedrock 19132 TCP+UDP) 또는",
            "대안 2: 오라클 클라우드 24시간 무료 서버(Always Free ARM)에서 서버를 돌리세요.",
        ]
    if code == "double_nat":
        return [
            "이중 공유기(NAT) 구조입니다. 상위 모뎀 공유기에서 DMZ 또는 포트포워딩으로",
            "아래 공유기를 거치거나, 공유기를 브리지 모드로 바꾸고, 아래 공유기에서 TCP+UDP 19132 를 포워딩하세요.",
            "또는 Playit.gg 터널 / 오라클 클라우드 24시간 무료 서버가 가장 간단합니다.",
        ]
    return []


def build_report(
    *,
    local_ip: str,
    public_ip: Optional[str],
    wan_ip: Optional[str],
    mapping_results: Sequence[Dict[str, object]],
    igd_found: bool,
    local_listening: bool,
    dry_run: bool,
    check_only: bool,
) -> Dict[str, object]:
    wan = classify_wan(wan_ip, public_ip)
    code = wan["code"]
    mapped_ok = any(bool(m.get("ok")) for m in mapping_results)
    same_wifi = f"{local_ip}:{LAN_ADDRESS_PORT}"
    outside = f"{public_ip}:{LAN_ADDRESS_PORT}" if public_ip else None

    advice: List[str] = []
    if not local_listening:
        advice.append(
            "로컬 TCP 19132 이 아직 listen 중이 아닙니다. 서버(Geyser NetherNet)를 먼저 시작한 뒤 다시 확인하세요."
        )
    if check_only:
        advice.append("--check-only: UPnP/공인 IP 조회는 건너뛰었습니다.")
    elif not igd_found:
        advice.append(
            "공유기 UPnP(IGD)를 찾지 못했습니다. 공유기 설정에서 UPnP 를 켜거나, "
            "공유기에서 TCP+UDP 19132 를 수동 포워딩하세요."
        )
    elif not dry_run and not mapped_ok:
        advice.append(
            "UPnP 자동 포트 매핑(AddPortMapping)에 실패했습니다. 공유기에서 TCP 19132 와 UDP 19132 둘 다 수동 포워딩하세요. "
            "UDP 만 열면 Terracotta InitialConnection-149 가 계속 발생합니다."
        )
    elif dry_run and igd_found:
        advice.append("--dry-run: AddPortMapping 은 시도하지 않았고 계획만 표시했습니다.")
    advice.extend(_advice_for_wan(code))
    if code == "public_ok" and (mapped_ok or dry_run):
        advice.append(
            "UPnP 매핑이 준비되면 다른 집 친구는 {0} 로 접속합니다. 같은 집 Wi-Fi 는 {1} 입니다.".format(
                outside or "공인 IP:19132", same_wifi
            )
        )

    return {
        "tool": "net_autofix",
        "version": TOOL_VERSION,
        "local_ip": local_ip,
        "public_ip": public_ip,
        "igd_found": igd_found,
        "router_wan_ip": wan_ip,
        "wan": wan,
        "port_mappings": list(mapping_results),
        "local_19132_listening": local_listening,
        "addresses": {"same_wifi": same_wifi, "outside_home": outside},
        "advice": advice,
        "dry_run": dry_run,
        "check_only": check_only,
    }


def run_diagnostics(
    *,
    dry_run: bool = False,
    check_only: bool = False,
    timeout: float = 2.0,
    detect_local: callable = detect_local_ipv4,
    get_public: callable = get_public_ip,
    ssdp: callable = ssdp_discover,
    fetch_xml: callable = _http_get_text,
    check_listen: callable = check_local_port_listening,
    add_mapping: callable = upnp_add_port_mapping,
    get_wan_ip: callable = upnp_get_external_ip,
) -> Dict[str, object]:
    """진단 파이프라인 — 테스트에서 모든 I/O 함수를 주입(mock)할 수 있다."""
    local_ip = detect_local()
    local_listening = check_listen(LAN_ADDRESS_PORT, "127.0.0.1", 0.4)

    public_ip: Optional[str] = None
    wan_ip: Optional[str] = None
    igd_found = False
    mapping_results: List[Dict[str, object]] = []

    if check_only:
        return build_report(
            local_ip=local_ip,
            public_ip=None,
            wan_ip=None,
            mapping_results=[],
            igd_found=False,
            local_listening=local_listening,
            dry_run=dry_run,
            check_only=True,
        )

    public_ip = get_public(timeout)
    locations: List[str] = []
    try:
        locations = list(ssdp(timeout))
    except Exception:  # noqa: BLE001 - 탐색 실패는 진단 결과로 처리
        locations = []
    service: Optional[Dict[str, str]] = None
    for loc in locations:
        try:
            xml_bytes = fetch_xml(loc, timeout)
            if isinstance(xml_bytes, str):
                xml_bytes = xml_bytes.encode("utf-8")
            services = find_igd_services(xml_bytes, loc)
            service = select_igd_control(services)
            if service:
                igd_found = True
                break
        except Exception:  # noqa: BLE001
            continue

    if service:
        wan_ip = get_wan_ip(service, timeout)
        for port, proto, desc in PORT_MAPPINGS:
            entry: Dict[str, object] = {
                "port": port,
                "protocol": proto,
                "description": desc,
                "ok": False,
                "detail": "",
            }
            if dry_run:
                entry["detail"] = f"[dry-run] 계획: {port}/{proto} → {local_ip}:{port}"
            else:
                ok, detail = add_mapping(service, port, proto, local_ip, port, desc, 3600, timeout)
                entry["ok"] = bool(ok)
                entry["detail"] = detail
            mapping_results.append(entry)
    else:
        for port, proto, desc in PORT_MAPPINGS:
            mapping_results.append(
                {
                    "port": port,
                    "protocol": proto,
                    "description": desc,
                    "ok": False,
                    "detail": "UPnP IGD 없음 — 매핑 시도 안 함",
                }
            )

    return build_report(
        local_ip=local_ip,
        public_ip=public_ip,
        wan_ip=wan_ip,
        mapping_results=mapping_results,
        igd_found=igd_found,
        local_listening=local_listening,
        dry_run=dry_run,
        check_only=False,
    )


# ---------------------------------------------------------------------------
# 출력
# ---------------------------------------------------------------------------

def render_text(report: Dict[str, object]) -> str:
    wan = report["wan"]  # type: ignore[index]
    addresses = report["addresses"]  # type: ignore[index]
    lines: List[str] = []
    lines.append("=" * 64)
    lines.append("  CrossPlay Forge — 원클릭 네트워크 자동 점검 (net_autofix v12.5)")
    lines.append("=" * 64)
    lines.append(f"[로컬 IP]        {report['local_ip']}")
    lines.append(f"[외부 공인 IP]   {report['public_ip'] or '미확인 (인터넷 조회 실패 또는 --check-only)'}")
    lines.append(f"[공유기 WAN IP]  {report['router_wan_ip'] or '미확인'}")
    lines.append(f"[UPnP IGD]       {'찾음' if report['igd_found'] else '못 찾음'}")
    lines.append(f"[WAN 판별]       {wan['label']} — {wan['detail']}")
    lines.append(
        f"[로컬 TCP 19132] {'listen 중 (NetherNet 시그널링 대기)' if report['local_19132_listening'] else '대기 아님 (서버가 꺼져 있거나 아직 시작 전)'}"
    )
    lines.append("")
    lines.append("── 포트 매핑 (19132 TCP+UDP · 25565 TCP) ──")
    for m in report["port_mappings"]:  # type: ignore[union-attr]
        mark = "OK" if m.get("ok") else ("계획" if report["dry_run"] else "실패")
        lines.append(f"  [{mark}] {m['port']}/{m['protocol']}  {m['detail']}")
    lines.append("")
    lines.append("── 접속 주소 (친구에게 알려줄 주소) ──")
    lines.append(f"  같은 집 Wi-Fi :  {addresses['same_wifi']}")  # type: ignore[index]
    lines.append(f"  다른 집 친구 :  {addresses['outside_home'] or '공인 IP 미확인 — 위 안내를 먼저 해결하세요'}")
    lines.append("")
    if report["advice"]:  # type: ignore[truthy-bool]
        lines.append("── 다음 조치 ──")
        for a in report["advice"]:  # type: ignore[union-attr]
            lines.append(f"  * {a}")
        lines.append("")
    lines.append("참고: 19132 는 TCP(NetherNet 시그널링)와 UDP(게임 통신) 둘 다 열어야 합니다.")
    lines.append("      UDP 만 열면 다른 집 친구 폰에서 Terracotta (InitialConnection-149) 가 뜹니다.")
    return "\n".join(lines)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="net_autofix.py",
        description="CrossPlay Forge — UPnP/방화벽/CGNAT 원클릭 네트워크 자동 진단 (v12.5)",
        add_help=True,
    )
    parser.add_argument("--dry-run", action="store_true", help="실제 포트 매핑 없이 계획만 출력")
    parser.add_argument("--check-only", action="store_true", help="UPnP/공인 IP 조회 없이 로컬 정보만 확인")
    parser.add_argument("--json", action="store_true", dest="as_json", help="결과를 JSON 으로 출력")
    parser.add_argument("--timeout", type=float, default=2.0, help="네트워크 조회 타임아웃(초, 기본 2.0)")
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    try:
        args = parser.parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:  # argparse 도움말/오류 종료 코드 그대로
        return int(exc.code or 0)
    if args.timeout <= 0 or args.timeout > 30:
        print("[오류] --timeout 은 0 초과 30 이하로 지정하세요.", file=sys.stderr)
        return 1
    try:
        report = run_diagnostics(dry_run=args.dry_run, check_only=args.check_only, timeout=args.timeout)
    except Exception as exc:  # noqa: BLE001
        print(f"[오류] 진단 실패: {exc}", file=sys.stderr)
        return 2
    if args.as_json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(render_text(report))
    return 0


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    raise SystemExit(main())
