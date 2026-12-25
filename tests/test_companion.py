import json
import threading
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest

from busybar_cclimits import limits
from busybar_cclimits.cli import main
from busybar_cclimits.companion import companion_server, snapshot

NOW = 1_800_000_000
TOKEN = "a" * 43


def test_snapshot_uses_only_statusline_usage_and_reset(tmp_path):
    path = tmp_path / "limits.json"
    initial = {
        "five_hour": {"used_percentage": 42, "resets_at": NOW + 300, "prompt": "private"},
        "seven_day": {"used_percentage": 16.5, "resets_at": NOW + 600, "used_usd": 123},
        "spend_limit": {"used_percentage": 50},
    }
    limits.record(path, {"rate_limits": initial, "model": "private"}, NOW)
    limits.record_limits(path, {"five_hour": {"used_percentage": 91}}, NOW + 1)
    assert snapshot(path, NOW + 2) == {
        "version": 1,
        "five_hour": {"used_percentage": 42, "resets_at": NOW + 300},
        "seven_day": {"used_percentage": 16.5, "resets_at": NOW + 600},
    }


def test_snapshot_keeps_statusline_reset_when_window_drops_out(tmp_path):
    path = tmp_path / "limits.json"
    status = {"rate_limits": {"five_hour": {"used_percentage": 42, "resets_at": NOW + 5}}}
    limits.record(path, status, NOW)
    limits.record(path, {}, NOW + 6)
    assert snapshot(path, NOW + 6)["five_hour"] == {"used_percentage": 0, "resets_at": None}


def test_snapshot_has_no_data_for_missing_corrupt_or_api_only_feed(tmp_path):
    path = tmp_path / "limits.json"
    for expected in ({}, "garbled", {"rate_limits": {"five_hour": {"used_percentage": 91}}}):
        path.write_text(expected if isinstance(expected, str) else json.dumps(expected))
        assert snapshot(path, NOW) == {"version": 1, "five_hour": None, "seven_day": None}


def test_statusline_updates_even_when_usage_api_wrote_same_value(tmp_path):
    path = tmp_path / "limits.json"
    window = {"used_percentage": 83, "resets_at": NOW + 300}
    limits.record(path, {}, NOW)
    limits.record_limits(path, {"five_hour": window}, NOW + 1)
    limits.record(path, {"rate_limits": {"five_hour": window}}, NOW + 2)
    assert snapshot(path, NOW + 2)["five_hour"] == window


def test_local_endpoint_requires_token_and_returns_current_snapshot(tmp_path):
    path = tmp_path / "limits.json"
    with companion_server("127.0.0.1", 0, path, TOKEN) as server:
        worker = threading.Thread(target=server.serve_forever)
        worker.start()
        try:
            base = f"http://127.0.0.1:{server.server_port}"
            for headers in ({}, {"X-Busy-Token": "incorrect"}):
                with pytest.raises(HTTPError) as exc:
                    urlopen(Request(base + "/v1/limits", headers=headers), timeout=2)
                assert exc.value.code == 401
                exc.value.close()
            headers = {"X-Busy-Token": TOKEN}
            with pytest.raises(HTTPError) as exc:
                urlopen(Request(base + "/invalid", headers=headers), timeout=2)
            assert exc.value.code == 404
            exc.value.close()
            limits.record(path, {"rate_limits": {"seven_day": {"used_percentage": 84}}}, NOW)
            with urlopen(Request(base + "/v1/limits", headers=headers), timeout=2) as response:
                assert response.headers["Cache-Control"] == "no-store"
                assert json.load(response) == {
                    "version": 1,
                    "five_hour": None,
                    "seven_day": {"used_percentage": 84, "resets_at": None},
                }
        finally:
            server.shutdown()
            worker.join()


def test_cli_requires_a_separate_token(monkeypatch, capsys):
    monkeypatch.delenv("BUSYBAR_CCLIMITS_COMPANION_TOKEN", raising=False)
    assert main(["companion", "--bind", "127.0.0.1"]) == 1
    assert "BUSYBAR_CCLIMITS_COMPANION_TOKEN" in capsys.readouterr().err


@pytest.mark.parametrize("host", ["0.0.0.0", "8.8.8.8", "localhost", "192.0.2.1", "::1"])
def test_companion_rejects_binds_outside_private_ipv4(tmp_path, host):
    with pytest.raises(ValueError, match="private IPv4"):
        companion_server(host, 0, tmp_path / "limits.json", TOKEN)
