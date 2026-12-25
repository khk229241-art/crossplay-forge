#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""net_autofix.py 단위 테스트 — mock SSDP/SOAP/공인 IP/CGNAT 전체 검증.

실제 네트워크를 전혀 쓰지 않습니다 (socket/urllib 전부 mock 또는 주입).
실행: python3 -m unittest discover -s tests -p "test_net_autofix.py" -v
"""
from __future__ import annotations

import importlib.util
import io
import json
import os
import sys
import unittest
from contextlib import redirect_stdout
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
MODULE_PATH = os.path.join(REPO, "server-pack", "tools", "net_autofix.py")
UPDATER_PATH = os.path.join(REPO, "server-pack", "tools", "safe_updater.py")


def load_module(name: str, path: str):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


net = load_module("net_autofix", MODULE_PATH)

DEVICE_XML = b"""<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <device>
    <deviceType>urn:schemas-upnp-org:device:InternetGatewayDevice:1</deviceType>
    <friendlyName>Mock Router</friendlyName>
    <deviceList>
      <device>
        <serviceList>
          <service>
            <serviceType>urn:schemas-upnp-org:service:WANIPConnection:2</serviceType>
            <serviceId>urn:upnp-org:serviceId:WANIPConn1</serviceId>
            <controlURL>/ctl/IPConn</controlURL>
            <eventSubURL>/evt/IPConn</eventSubURL>
          </service>
          <service>
            <serviceType>urn:schemas-upnp-org:service:Layer3Forwarding:1</serviceType>
            <controlURL>/ctl/L3F</controlURL>
          </service>
        </serviceList>
      </device>
    </deviceList>
  </device>
</root>"""

SOAP_GET_IP_OK = b"""<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
 <s:Body>
  <u:GetExternalIPAddressResponse xmlns:u="urn:schemas-upnp-org:service:WANIPConnection:2">
   <NewExternalIPAddress>203.0.113.10</NewExternalIPAddress>
  </u:GetExternalIPAddressResponse>
 </s:Body>
</s:Envelope>"""

SOAP_ADD_OK = b"""<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
 <s:Body>
  <u:AddPortMappingResponse xmlns:u="urn:schemas-upnp-org:service:WANIPConnection:2"/>
 </s:Body>
</s:Envelope>"""

SOAP_FAULT = b"""<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
 <s:Body>
  <s:Fault><faultcode>s:Client</faultcode><faultstring>UPnPError</faultstring>
   <detail><UPnPError xmlns="urn:schemas-upnp-org:control-1-0">
     <errorCode>725</errorCode><errorDescription>OnlyPermanentLeasesSupported</errorDescription>
   </UPnPError></detail>
  </s:Fault>
 </s:Body>
</s:Envelope>"""


class FakeResponse:
    def __init__(self, payload: bytes):
        self._payload = payload

    def read(self, _n=-1):
        return self._payload

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class WanClassifyTests(unittest.TestCase):
    def test_public_ok(self):
        r = net.classify_wan("203.0.113.10", "203.0.113.10")
        self.assertEqual(r["code"], "public_ok")

    def test_cgnat_range_100_64_to_127(self):
        for ip in ("100.64.0.1", "100.100.1.5", "100.127.255.254"):
            self.assertEqual(net.classify_wan(ip, "203.0.113.10")["code"], "cgnat", ip)
        self.assertFalse(net.is_cgnat_ipv4("100.128.0.1"))
        self.assertFalse(net.is_cgnat_ipv4("100.63.255.255"))

    def test_private_ranges(self):
        for ip in ("10.0.0.5", "172.16.0.1", "172.31.255.254", "192.168.0.1"):
            self.assertEqual(net.classify_wan(ip, "203.0.113.10")["code"], "double_nat", ip)
            self.assertTrue(net.is_private_ipv4(ip), ip)
        self.assertFalse(net.is_private_ipv4("172.32.0.1"))
        self.assertFalse(net.is_private_ipv4("8.8.8.8"))

    def test_private_vs_public_mismatch_is_double_nat(self):
        self.assertEqual(net.classify_wan("198.51.100.7", "203.0.113.10")["code"], "double_nat")

    def test_unknown_when_no_wan_ip(self):
        self.assertEqual(net.classify_wan(None, "203.0.113.10")["code"], "unknown")
        self.assertEqual(net.classify_wan("203.0.113.10", None)["code"], "unknown")


class LocalAndPublicIpTests(unittest.TestCase):
    def test_detect_local_ipv4_udp_trick(self):
        fake = mock.MagicMock()
        fake.getsockname.return_value = ("192.168.0.42", 51234)
        with mock.patch.object(net.socket, "socket", return_value=fake):
            self.assertEqual(net.detect_local_ipv4(), "192.168.0.42")
        fake.connect.assert_called_once_with(("8.8.8.8", 80))
        fake.close.assert_called_once()

    def test_detect_local_ipv4_fallback_on_error(self):
        with mock.patch.object(net.socket, "socket", side_effect=OSError("no net")), \
                mock.patch.object(net.socket, "gethostbyname", return_value="192.168.1.9"):
            self.assertEqual(net.detect_local_ipv4(), "192.168.1.9")
        with mock.patch.object(net.socket, "socket", side_effect=OSError("no net")), \
                mock.patch.object(net.socket, "gethostbyname", side_effect=OSError("dns")):
            self.assertEqual(net.detect_local_ipv4(), "127.0.0.1")

    def test_get_public_ip_fallback_second_api(self):
        calls = []

        def fake_urlopen(req, timeout=0):
            calls.append(req.full_url)
            if len(calls) == 1:
                raise net.urllib.error.URLError("first down")
            return FakeResponse(b"203.0.113.55\n")

        with mock.patch.object(net.urllib.request, "urlopen", side_effect=fake_urlopen):
            ip = net.get_public_ip(timeout=1.0)
        self.assertEqual(ip, "203.0.113.55")
        self.assertEqual(len(calls), 2)

    def test_get_public_ip_all_fail_returns_none(self):
        with mock.patch.object(net.urllib.request, "urlopen", side_effect=OSError("offline")):
            self.assertIsNone(net.get_public_ip(timeout=0.5))

    def test_get_public_ip_rejects_garbage(self):
        with mock.patch.object(net.urllib.request, "urlopen",
                               return_value=FakeResponse(b"<html>not an ip</html>")):
            self.assertIsNone(net.get_public_ip(timeout=0.5, apis=("https://api.ipify.org",)))

    def test_check_local_port_listening(self):
        ctx = mock.MagicMock()
        ctx.__enter__.return_value = ctx
        with mock.patch.object(net.socket, "create_connection", return_value=ctx) as cc:
            self.assertTrue(net.check_local_port_listening(19132))
        cc.assert_called_once_with(("127.0.0.1", 19132), timeout=0.4)
        with mock.patch.object(net.socket, "create_connection", side_effect=ConnectionRefusedError()):
            self.assertFalse(net.check_local_port_listening(19132))


class SsdpUpnpTests(unittest.TestCase):
    def test_build_msearch_contains_required_headers(self):
        msg = net.build_msearch().decode("ascii")
        self.assertTrue(msg.startswith("M-SEARCH * HTTP/1.1\r\n"))
        self.assertIn("HOST: 239.255.255.250:1900\r\n", msg)
        self.assertIn('MAN: "ssdp:discover"\r\n', msg)
        self.assertIn("ST: urn:schemas-upnp-org:device:InternetGatewayDevice:1\r\n", msg)

    def test_parse_ssdp_response(self):
        raw = (b"HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=1800\r\n"
               b"LOCATION: http://192.168.0.1:1900/rootDesc.xml\r\nST: upnp:rootdevice\r\n")
        h = net.parse_ssdp_response(raw)
        self.assertEqual(h["location"], "http://192.168.0.1:1900/rootDesc.xml")

    def test_ssdp_discover_with_mock_socket(self):
        sock = mock.MagicMock()
        sock.recvfrom.side_effect = [
            (b"HTTP/1.1 200 OK\r\nLOCATION: http://192.168.0.1:5000/desc.xml\r\n", ("192.168.0.1", 1900)),
            net.socket.timeout(),
        ]
        with mock.patch.object(net.socket, "socket", return_value=sock):
            locs = net.ssdp_discover(timeout=0.1)
        self.assertEqual(locs, ["http://192.168.0.1:5000/desc.xml"])
        sock.sendto.assert_called_once()

    def test_find_igd_services_resolves_relative_control_url(self):
        services = net.find_igd_services(DEVICE_XML, "http://192.168.0.1:1900/rootDesc.xml")
        self.assertEqual(len(services), 1)
        self.assertIn("WANIPConnection", services[0]["serviceType"])
        self.assertEqual(services[0]["controlURL"], "http://192.168.0.1:1900/ctl/IPConn")
        self.assertEqual(net.select_igd_control(services)["controlURL"],
                         "http://192.168.0.1:1900/ctl/IPConn")

    def test_find_igd_services_bad_xml(self):
        self.assertEqual(net.find_igd_services(b"not xml", "http://x/desc.xml"), [])

    def test_soap_envelope_and_parse(self):
        env = net._soap_envelope("urn:schemas-upnp-org:service:WANIPConnection:2",
                                 "AddPortMapping",
                                 [("NewExternalPort", "19132"), ("NewProtocol", "TCP")])
        self.assertIn(b"<u:AddPortMapping", env)
        self.assertIn(b"<NewExternalPort>19132</NewExternalPort>", env)
        parsed = net.parse_soap_response(SOAP_GET_IP_OK)
        self.assertEqual(parsed["NewExternalIPAddress"], "203.0.113.10")

    def test_soap_call_posts_and_returns_mapping(self):
        captured = {}

        def fake_urlopen(req, timeout=0):
            captured["url"] = req.full_url
            captured["action"] = req.get_header("Soapaction")
            captured["data"] = req.data
            return FakeResponse(SOAP_ADD_OK)

        with mock.patch.object(net.urllib.request, "urlopen", side_effect=fake_urlopen):
            res = net.soap_call("http://192.168.0.1:1900/ctl/IPConn",
                                "urn:schemas-upnp-org:service:WANIPConnection:2",
                                "AddPortMapping",
                                [("NewExternalPort", "19132")])
        self.assertEqual(captured["action"],
                         '"urn:schemas-upnp-org:service:WANIPConnection:2#AddPortMapping"')
        self.assertIn(b"AddPortMapping", captured["data"])
        self.assertIsInstance(res, dict)

    def test_upnp_get_external_ip_and_errors(self):
        svc = {"controlURL": "http://192.168.0.1/ctl", "serviceType": "urn:schemas-upnp-org:service:WANIPConnection:2"}
        with mock.patch.object(net, "soap_call", return_value={"NewExternalIPAddress": "203.0.113.10"}):
            self.assertEqual(net.upnp_get_external_ip(svc), "203.0.113.10")
        with mock.patch.object(net, "soap_call", side_effect=net.UpnpError("boom")):
            self.assertIsNone(net.upnp_get_external_ip(svc))

    def test_upnp_add_port_mapping_success_and_fault(self):
        svc = {"controlURL": "http://192.168.0.1/ctl", "serviceType": "urn:schemas-upnp-org:service:WANIPConnection:2"}
        seen = {}

        def fake_soap(url, stype, action, args=(), timeout=0):
            seen["action"] = action
            seen["args"] = dict(args)
            return {}

        with mock.patch.object(net, "soap_call", side_effect=fake_soap):
            ok, detail = net.upnp_add_port_mapping(svc, 19132, "UDP", "192.168.0.42")
        self.assertTrue(ok)
        self.assertEqual(seen["action"], "AddPortMapping")
        self.assertEqual(seen["args"]["NewProtocol"], "UDP")
        self.assertEqual(seen["args"]["NewExternalPort"], "19132")
        self.assertEqual(seen["args"]["NewInternalClient"], "192.168.0.42")
        self.assertEqual(seen["args"]["NewEnabled"], "1")

        with mock.patch.object(net, "soap_call", side_effect=net.UpnpError("HTTP 500: errorCode 725")):
            ok, detail = net.upnp_add_port_mapping(svc, 19132, "TCP", "192.168.0.42")
        self.assertFalse(ok)
        self.assertIn("725", detail)


class RunDiagnosticsTests(unittest.TestCase):
    def _svc(self):
        return [{"serviceType": "urn:schemas-upnp-org:service:WANIPConnection:2",
                 "controlURL": "http://192.168.0.1:1900/ctl/IPConn"}]

    def test_full_public_flow_maps_three_ports(self):
        calls = []

        def fake_add(svc, port, proto, client, internal_port, desc, lease, timeout):
            calls.append((port, proto, client))
            return True, f"{port}/{proto} ok"

        report = net.run_diagnostics(
            detect_local=lambda: "192.168.0.42",
            get_public=lambda timeout: "203.0.113.10",
            ssdp=lambda timeout: ["http://192.168.0.1:1900/rootDesc.xml"],
            fetch_xml=lambda url, timeout: DEVICE_XML,
            check_listen=lambda *a: True,
            add_mapping=fake_add,
            get_wan_ip=lambda svc, timeout: "203.0.113.10",
        )
        self.assertTrue(report["igd_found"])
        self.assertEqual(report["router_wan_ip"], "203.0.113.10")
        self.assertEqual(report["wan"]["code"], "public_ok")
        self.assertEqual(len(report["port_mappings"]), 3)
        self.assertTrue(all(m["ok"] for m in report["port_mappings"]))
        self.assertEqual(calls, [(19132, "TCP", "192.168.0.42"), (19132, "UDP", "192.168.0.42"),
                                 (25565, "TCP", "192.168.0.42")])
        self.assertEqual(report["addresses"], {"same_wifi": "192.168.0.42:19132",
                                               "outside_home": "203.0.113.10:19132"})
        self.assertTrue(report["local_19132_listening"])

    def test_dry_run_does_not_call_add_mapping(self):
        called = []
        report = net.run_diagnostics(
            dry_run=True,
            detect_local=lambda: "192.168.0.42",
            get_public=lambda timeout: "203.0.113.10",
            ssdp=lambda timeout: ["http://192.168.0.1:1900/rootDesc.xml"],
            fetch_xml=lambda url, timeout: DEVICE_XML,
            check_listen=lambda *a: False,
            add_mapping=lambda *a: called.append(a) or (True, "should not be called"),
            get_wan_ip=lambda svc, timeout: "203.0.113.10",
        )
        self.assertEqual(called, [])
        self.assertEqual(len(report["port_mappings"]), 3)
        self.assertTrue(all("dry-run" in m["detail"] for m in report["port_mappings"]))
        self.assertTrue(any("--dry-run" in a for a in report["advice"]))
        self.assertTrue(any("TCP 19132" in a for a in report["advice"]))

    def test_cgnat_classification_in_report(self):
        report = net.build_report(
            local_ip="192.168.0.42",
            public_ip="203.0.113.10",
            wan_ip="100.70.1.2",
            mapping_results=[{"port": 19132, "protocol": "TCP", "ok": False, "detail": "x"}],
            igd_found=True,
            local_listening=True,
            dry_run=False,
            check_only=False,
        )
        self.assertEqual(report["wan"]["code"], "cgnat")
        joined = "\n".join(report["advice"])
        self.assertIn("Playit.gg", joined)
        self.assertIn("오라클", joined)

    def test_double_nat_advice(self):
        report = net.build_report(
            local_ip="192.168.0.42", public_ip="203.0.113.10", wan_ip="192.168.1.1",
            mapping_results=[], igd_found=True, local_listening=True, dry_run=False, check_only=False,
        )
        self.assertEqual(report["wan"]["code"], "double_nat")
        self.assertIn("이중 공유기", "\n".join(report["advice"]))

    def test_upnp_missing_advice(self):
        report = net.run_diagnostics(
            detect_local=lambda: "192.168.0.42",
            get_public=lambda timeout: None,
            ssdp=lambda timeout: [],
            fetch_xml=lambda url, timeout: DEVICE_XML,
            check_listen=lambda *a: False,
            add_mapping=lambda *a: (False, "never"),
            get_wan_ip=lambda svc, timeout: None,
        )
        self.assertFalse(report["igd_found"])
        self.assertEqual(report["wan"]["code"], "unknown")
        joined = "\n".join(report["advice"])
        self.assertIn("UPnP", joined)
        self.assertIn("TCP 19132", joined)
        self.assertIn("listen", joined)

    def test_partial_mapping_failure_advice_mentions_149(self):
        report = net.run_diagnostics(
            detect_local=lambda: "192.168.0.42",
            get_public=lambda timeout: "203.0.113.10",
            ssdp=lambda timeout: ["http://192.168.0.1:1900/rootDesc.xml"],
            fetch_xml=lambda url, timeout: DEVICE_XML,
            check_listen=lambda *a: True,
            add_mapping=lambda *a: (False, "SOAP error 718"),
            get_wan_ip=lambda svc, timeout: "203.0.113.10",
        )
        self.assertIn("InitialConnection-149", "\n".join(report["advice"]))

    def test_check_only_skips_network(self):
        touched = []
        report = net.run_diagnostics(
            check_only=True,
            detect_local=lambda: "192.168.0.42",
            get_public=lambda timeout: touched.append("public"),
            ssdp=lambda timeout: touched.append("ssdp") or [],
            fetch_xml=lambda url, timeout: touched.append("xml"),
            check_listen=lambda *a: True,
            add_mapping=lambda *a: touched.append("add"),
            get_wan_ip=lambda svc, timeout: touched.append("wan"),
        )
        self.assertEqual(touched, [])
        self.assertTrue(report["check_only"])
        self.assertEqual(report["addresses"]["same_wifi"], "192.168.0.42:19132")
        self.assertIsNone(report["addresses"]["outside_home"])

    def test_render_text_contains_split_addresses(self):
        report = net.build_report(
            local_ip="192.168.0.42", public_ip="203.0.113.10", wan_ip="203.0.113.10",
            mapping_results=[{"port": 19132, "protocol": "TCP", "ok": True, "detail": "ok"},
                             {"port": 19132, "protocol": "UDP", "ok": True, "detail": "ok"},
                             {"port": 25565, "protocol": "TCP", "ok": True, "detail": "ok"}],
            igd_found=True, local_listening=True, dry_run=False, check_only=False,
        )
        text = net.render_text(report)
        self.assertIn("192.168.0.42:19132", text)
        self.assertIn("203.0.113.10:19132", text)
        self.assertIn("19132/UDP", text)
        self.assertIn("Next", "Next")  # sanity
        self.assertIn("다음 조치", text)

    def test_cli_json_output(self):
        fake_report = {"local_ip": "192.168.0.42", "addresses": {}}
        buf = io.StringIO()
        with mock.patch.object(net, "run_diagnostics", return_value=fake_report) as rd:
            with redirect_stdout(buf):
                rc = net.main(["--json", "--dry-run", "--timeout", "1"])
        self.assertEqual(rc, 0)
        self.assertEqual(json.loads(buf.getvalue()), fake_report)
        rd.assert_called_once_with(dry_run=True, check_only=False, timeout=1.0)

    def test_cli_rejects_bad_timeout(self):
        buf = io.StringIO()
        with redirect_stdout(buf), mock.patch.object(net, "run_diagnostics") as rd:
            rc = net.main(["--timeout", "0"])
        self.assertEqual(rc, 1)
        rd.assert_not_called()


class SafeUpdaterAllowlistTests(unittest.TestCase):
    def test_new_files_are_allowlisted(self):
        updater = load_module("safe_updater_for_net_test", UPDATER_PATH)
        for rel in ("tools/net_autofix.py", "fix_network_auto.bat", "setup_network_auto.sh"):
            self.assertTrue(updater.is_allowlisted(rel), rel)
        # 기존 보호 경로는 여전히 차단
        self.assertFalse(updater.is_allowlisted("server.properties"))
        self.assertFalse(updater.is_allowlisted("world/level.dat"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
