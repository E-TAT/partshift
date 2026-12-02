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


def test_candidate_scoring_and_surge_forecast():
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

    forecast = client.get("/ai/forecast/surge?city=Bengaluru")
    assert forecast.status_code == 200
    assert len(forecast.json()["forecasts"]) == 7
