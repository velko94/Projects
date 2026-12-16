import os
from urllib import error, request
import json

from database.factory import get_zone_repository

MAX_WATERING_MINUTES = 60
MAX_WATERING_SECONDS = MAX_WATERING_MINUTES * 60


def send_ntfy_alert(message: str, title: str = "Ravna Watchdog: Zone Shutoff") -> bool:
    topic = os.getenv("NTFY_TOPIC", "").strip()
    if not topic:
        return False

    base_url = os.getenv("NTFY_URL", "https://ntfy.sh").rstrip("/")
    url = f"{base_url}/{topic}"

    req = request.Request(
        url,
        data=message.encode("utf-8"),
        method="POST",
        headers={
            "Title": title,
            "Priority": "high",
            "Tags": "warning,droplet",
        },
    )
    try:
        with request.urlopen(req, timeout=5) as resp:
            return 200 <= resp.status < 300
    except error.URLError:
        return False


def send_sns_alert(message: str, subject: str = "Ravna Watchdog: Zone Shutoff") -> bool:
    topic_arn = os.getenv("SNS_TOPIC_ARN", "").strip()
    if not topic_arn:
        return False

    import boto3

    region = os.getenv("AWS_REGION", "eu-central-1")
    client = boto3.client("sns", region_name=region)
    client.publish(TopicArn=topic_arn, Subject=subject, Message=message)
    return True


def run_watchdog(max_seconds: int = MAX_WATERING_SECONDS) -> dict:
    repo = get_zone_repository()
    stopped_zones = repo.shutoff_stale_zones(max_seconds=max_seconds)

    alerts_sent = {"ntfy": 0, "sns": 0}
    for zone in stopped_zones:
        zone_name = zone.get("name") or f"Zone {zone.get('id')}"
        duration = zone.get("last_watered_duration") or ">60m"
        msg = f"Stopped '{zone_name}' (id={zone.get('id')}) after {duration} (limit: {MAX_WATERING_MINUTES}m)."

        if send_ntfy_alert(msg):
            alerts_sent["ntfy"] += 1
        try:
            if send_sns_alert(msg):
                alerts_sent["sns"] += 1
        except Exception:
            pass

    return {
        "stopped_count": len(stopped_zones),
        "stopped_zones": stopped_zones,
        "alerts_sent": alerts_sent,
    }


if __name__ == "__main__":
    print(json.dumps(run_watchdog(), ensure_ascii=False))