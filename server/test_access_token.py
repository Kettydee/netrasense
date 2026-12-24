"""Access-token gate for the vision server.

CORS only constrains browsers. These tests cover the case it cannot: a direct
request from another machine on the same network, which is how the camera feed
and the enrolled face data would actually leak.
"""

import importlib

import pytest

vision_server = importlib.import_module("vision_server")
access_control = importlib.import_module("access_control")


LAN_CLIENT = {"REMOTE_ADDR": "192.168.1.73"}
LOCAL_CLIENT = {"REMOTE_ADDR": "127.0.0.1"}


@pytest.fixture
def client():
    vision_server.app.config["TESTING"] = True
    with vision_server.app.test_client() as test_client:
        yield test_client


@pytest.fixture
def guarded(monkeypatch):
    """A server that is listening on the network, so the token is required."""
    monkeypatch.setattr(access_control, "REQUIRE_TOKEN", True)
    monkeypatch.setattr(access_control, "ACCESS_TOKEN", "test-token-abc")


def test_lan_request_without_token_is_refused(client, guarded):
    response = client.get("/api/status", environ_base=LAN_CLIENT)
    assert response.status_code == 401


def test_lan_request_with_wrong_token_is_refused(client, guarded):
    response = client.get(
        "/api/status",
        headers={"X-NetraSense-Token": "not-the-token"},
        environ_base=LAN_CLIENT,
    )
    assert response.status_code == 401


def test_face_list_is_not_readable_from_the_network_without_a_token(client, guarded):
    """Enrolled faces are biometric data about real people."""
    response = client.get("/api/face/list", environ_base=LAN_CLIENT)
    assert response.status_code == 401


def test_video_feed_is_not_viewable_from_the_network_without_a_token(client, guarded):
    response = client.get("/video_feed", environ_base=LAN_CLIENT)
    assert response.status_code == 401


def test_gemini_config_is_not_readable_from_the_network_without_a_token(client, guarded):
    response = client.get("/api/gemini-config", environ_base=LAN_CLIENT)
    assert response.status_code == 401


def test_header_token_is_accepted(client, guarded):
    response = client.get(
        "/api/status",
        headers={"X-NetraSense-Token": "test-token-abc"},
        environ_base=LAN_CLIENT,
    )
    assert response.status_code != 401


def test_query_token_is_accepted(client, guarded):
    """An <img src> tag cannot set headers, so the stream needs the query form."""
    response = client.get("/api/status?token=test-token-abc", environ_base=LAN_CLIENT)
    assert response.status_code != 401


def test_this_machine_never_needs_a_token(client, guarded):
    response = client.get("/api/status", environ_base=LOCAL_CLIENT)
    assert response.status_code != 401


def test_health_stays_open_so_the_app_can_probe_it(client, guarded):
    response = client.get("/api/health", environ_base=LAN_CLIENT)
    assert response.status_code != 401


def test_nothing_is_gated_when_bound_to_loopback(client, monkeypatch):
    monkeypatch.setattr(access_control, "REQUIRE_TOKEN", False)
    response = client.get("/api/status", environ_base=LAN_CLIENT)
    assert response.status_code != 401


def test_default_host_is_loopback():
    """The default must not expose the camera to the whole network."""
    parser = vision_server.build_arg_parser()
    assert parser.parse_args([]).host == "127.0.0.1"


def test_configure_access_leaves_loopback_open():
    access_control.REQUIRE_TOKEN = True
    access_control.configure_access(host="127.0.0.1")
    assert access_control.REQUIRE_TOKEN is False


def test_configure_access_gates_a_network_bind():
    access_control.ACCESS_TOKEN = None
    access_control.configure_access(host="0.0.0.0")
    assert access_control.REQUIRE_TOKEN is True
    assert access_control.ACCESS_TOKEN  # generated for this run
    access_control.REQUIRE_TOKEN = False


def test_insecure_opts_out_of_the_gate():
    access_control.configure_access(host="0.0.0.0", insecure=True)
    assert access_control.REQUIRE_TOKEN is False
