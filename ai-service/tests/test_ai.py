from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_blocks_scam_and_low_wage_shift():
    res = client.post(
        "/ai/moderation/shift-screen",
        json={
            "title": "Urgent Helper",
            "description": "Pay registration fee and call 9876543210",
            "payRate": 60,
            "payType": "HOURLY",
            "minWageFloor": 120,
            "durationHours": 5,
        },
    )
    assert res.status_code == 200
    assert res.json()["decision"] == "BLOCK"


def test_allows_clean_shift():
    res = client.post(
        "/ai/moderation/shift-screen",
        json={
            "title": "Banquet Service Steward",
            "description": "Evening dinner hospitality service and table setup.",
            "payRate": 220,
            "payType": "HOURLY",
            "minWageFloor": 140,
            "durationHours": 6,
        },
    )
    assert res.status_code == 200
    assert res.json()["decision"] == "ALLOW"


def test_candidate_scoring_and_city_evidence_gated_forecast():
    rank = client.post(
        "/ai/match/score-one",
        json={
            "workerId": "w1",
            "distanceMeters": 1200,
            "reliabilityScore": 95,
            "completedShifts": 12,
            "skills": ["Catering Service"],
            "roleName": "Catering Steward",
            "verifiedBadge": True,
        },
    )
    assert rank.status_code == 200
    assert rank.json()["matchScore"] > 80

    insufficient = client.get("/ai/forecast/surge?city=Jaipur&historical_shift_count=2")
    assert insufficient.status_code == 200
    assert insufficient.json()["evidenceStatus"] == "INSUFFICIENT_CITY_DATA"
    assert insufficient.json()["forecasts"] == []

    sufficient = client.get("/ai/forecast/surge?city=Bengaluru&historical_shift_count=12")
    assert sufficient.status_code == 200
    assert sufficient.json()["evidenceStatus"] == "SUFFICIENT_CITY_DATA"
    assert len(sufficient.json()["forecasts"]) == 7


def test_input_bounds_and_internal_key_protection(monkeypatch):
    bad = client.post(
        "/ai/moderation/shift-screen",
        json={
            "title": "Test",
            "description": "Valid description",
            "payRate": -50,
            "payType": "HOURLY",
            "minWageFloor": 120,
            "durationHours": 4,
        },
    )
    assert bad.status_code == 422

    monkeypatch.setenv("AI_INTERNAL_KEY", "test_internal_secret_key")
    unauth = client.get("/ai/forecast/surge?city=Bengaluru&historical_shift_count=2")
    assert unauth.status_code == 401
    auth = client.get(
        "/ai/forecast/surge?city=Bengaluru&historical_shift_count=2",
        headers={"x-internal-key": "test_internal_secret_key"},
    )
    assert auth.status_code == 200
